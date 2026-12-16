// SEBAS OS · Finanzas privado (Cloudflare Worker + KV).
// Dos claves: MAC_KEY (el Mac sube el libro y recoge correcciones) y APP_KEY (el móvil lee y corrige).
// Guarda el libro ya categorizado, las correcciones pendientes, las horas de KLIMB y la copia de la app del móvil.
const ORIGINS = ['https://sebastiansalas01.github.io', 'http://localhost:8080', 'http://127.0.0.1:8080'];

function cors(req) {
  const o = req.headers.get('Origin') || '';
  return ORIGINS.includes(o) ? {'Access-Control-Allow-Origin': o, 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS', 'Access-Control-Max-Age': '600'} : {};
}

function json(req, status, body) {
  return new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...cors(req)}});
}

async function same(a, b) {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  return crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(x, y) : new Uint8Array(x).every((v, i) => v === new Uint8Array(y)[i]);
}

async function who(req, env) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (await same(token, env.MAC_KEY)) return 'mac';
  if (await same(token, env.APP_KEY)) return 'app';
  return null;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors(req)});
    // Activar el móvil con un código de 6 cifras: lo crea el Mac, vale 10 minutos y una sola vez.
    // Con 5 intentos fallidos el código se anula.
    if (url.pathname === '/api/emparejar/usar' && req.method === 'POST') {
      const pair = JSON.parse(await env.DATOS.get('emparejar') || 'null');
      if (!pair || Date.now() > pair.exp) return json(req, 410, {error: 'Código caducado. Pide uno nuevo.'});
      const code = String((await req.json().catch(() => ({}))).code || '').replace(/\D/g, '');
      if (!(await same(code, pair.code))) {
        pair.tries = (pair.tries || 0) + 1;
        if (pair.tries >= 5) { await env.DATOS.delete('emparejar'); return json(req, 429, {error: 'Demasiados intentos. Pide un código nuevo.'}); }
        await env.DATOS.put('emparejar', JSON.stringify(pair), {expirationTtl: 900});
        return json(req, 403, {error: 'Código incorrecto.'});
      }
      await env.DATOS.delete('emparejar');
      return json(req, 200, {key: env.APP_KEY});
    }
    // Activación sin escribir nada: el móvil sin clave pide acceso con un id al azar y
    // pregunta cada pocos segundos; cuando el Mac lo aprueba, recibe la clave una sola vez.
    if (url.pathname === '/api/emparejar/pedir' && req.method === 'POST') {
      const id = String((await req.json().catch(() => ({}))).id || '');
      if (!/^[a-z0-9]{16,40}$/.test(id)) return json(req, 400, {error: 'id'});
      await env.DATOS.put('pedido:' + id, JSON.stringify({id, at: Date.now(), ua: (req.headers.get('User-Agent') || '').slice(0, 160)}), {expirationTtl: 900});
      return json(req, 200, {ok: true});
    }
    if (url.pathname === '/api/emparejar/estado' && req.method === 'GET') {
      const id = url.searchParams.get('id') || '';
      if (!/^[a-z0-9]{16,40}$/.test(id)) return json(req, 400, {error: 'id'});
      if (!(await env.DATOS.get('aprobado:' + id, {cacheTtl: 30}))) return json(req, 200, {listo: false});
      await env.DATOS.delete('aprobado:' + id); await env.DATOS.delete('pedido:' + id);
      return json(req, 200, {listo: true, key: env.APP_KEY});
    }
    if (!url.pathname.startsWith('/api/finanzas') && !['/api/actividad', '/api/respaldo', '/api/emparejar', '/api/emparejar/pedidos', '/api/emparejar/aprobar'].includes(url.pathname)) return json(req, 404, {error: 'no encontrado'});
    const role = await who(req, env);
    if (url.pathname === '/api/emparejar/pedidos' && req.method === 'GET') {
      if (role !== 'mac') return json(req, 403, {error: 'solo el Mac'});
      const {keys} = await env.DATOS.list({prefix: 'pedido:'});
      const out = (await Promise.all(keys.slice(0, 20).map(k => env.DATOS.get(k.name)))).filter(Boolean).map(v => JSON.parse(v));
      return json(req, 200, out.sort((a, b) => b.at - a.at));
    }
    if (url.pathname === '/api/emparejar/aprobar' && req.method === 'POST') {
      if (role !== 'mac') return json(req, 403, {error: 'solo el Mac'});
      const id = String((await req.json().catch(() => ({}))).id || '');
      if (!/^[a-z0-9]{16,40}$/.test(id)) return json(req, 400, {error: 'id'});
      await env.DATOS.put('aprobado:' + id, '1', {expirationTtl: 900});
      return json(req, 200, {ok: true});
    }
    if (url.pathname === '/api/emparejar' && req.method === 'POST') {
      if (role !== 'mac') return json(req, 403, {error: 'solo el Mac'});
      const n = new Uint32Array(1); crypto.getRandomValues(n);
      const code = String(n[0] % 1_000_000).padStart(6, '0');
      await env.DATOS.put('emparejar', JSON.stringify({code, exp: Date.now() + 10 * 60e3, tries: 0}), {expirationTtl: 900});
      return json(req, 200, {code, minutos: 10});
    }
    if (!role) return json(req, 401, {error: 'clave no válida'});

    // Copia de lo que la app guarda en el teléfono (hábitos, comida, agua, peso, ajustes).
    // Se guarda la última y una por día (30 días), para no perder nada si se borra la app.
    if (url.pathname === '/api/respaldo' && req.method === 'GET') {
      const dia = url.searchParams.get('dia');
      const key = dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? 'respaldo:' + dia : 'respaldo';
      return new Response(await env.DATOS.get(key) || 'null', {headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(req)}});
    }
    if (url.pathname === '/api/respaldo' && req.method === 'PUT') {
      if (role !== 'app') return json(req, 403, {error: 'solo el móvil'});
      const body = await req.text();
      if (body.length > 1_500_000) return json(req, 413, {error: 'demasiado grande'});
      const b = JSON.parse(body);
      if (!b || typeof b.data !== 'object' || !b.data) return json(req, 400, {error: 'formato'});
      await env.DATOS.put('respaldo', body);
      await env.DATOS.put('respaldo:' + new Date().toISOString().slice(0, 10), body, {expirationTtl: 30 * 86400});
      return json(req, 200, {ok: true});
    }

    // Deslizar hacia abajo en el móvil: pide al Mac que consulte Wise ya.
    // Se guarda la IP y el navegador del móvil para avisar a Wise de que estás delante (PSD2).
    if (url.pathname === '/api/finanzas/actualizar') {
      if (req.method === 'POST' && role === 'app') {
        await env.DATOS.put('actualizar', JSON.stringify({at: Date.now(), ip: req.headers.get('CF-Connecting-IP') || '', ua: (req.headers.get('User-Agent') || '').slice(0, 200)}), {expirationTtl: 3600});
        return json(req, 200, {ok: true});
      }
      if (req.method === 'GET' && role === 'mac') return new Response(await env.DATOS.get('actualizar') || 'null', {headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}});
      if (req.method === 'DELETE' && role === 'mac') { await env.DATOS.delete('actualizar'); return json(req, 200, {ok: true}); }
      return json(req, 403, {error: 'no permitido'});
    }

    // Horas activas de KLIMB (las calcula el Mac a partir de tus sesiones de Claude).
    if (url.pathname === '/api/actividad' && req.method === 'GET') {
      return new Response(await env.DATOS.get('actividad') || '{"dias":[]}', {headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(req)}});
    }
    if (url.pathname === '/api/actividad' && req.method === 'PUT') {
      if (role !== 'mac') return json(req, 403, {error: 'solo el Mac'});
      const body = await req.text();
      if (body.length > 2_000_000) return json(req, 413, {error: 'demasiado grande'});
      if (!Array.isArray(JSON.parse(body).dias)) return json(req, 400, {error: 'formato'});
      await env.DATOS.put('actividad', body);
      return json(req, 200, {ok: true});
    }
    if (url.pathname === '/api/finanzas' && req.method === 'GET') {
      const ledger = await env.DATOS.get('ledger');
      const pending = JSON.parse(await env.DATOS.get('correcciones') || '[]');
      return new Response(ledger || '{"rows":[]}', {headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Pending': String(pending.length), ...cors(req)}});
    }
    if (url.pathname === '/api/finanzas' && req.method === 'PUT') {
      if (role !== 'mac') return json(req, 403, {error: 'solo el Mac sube el libro'});
      const body = await req.text();
      if (body.length > 20_000_000) return json(req, 413, {error: 'demasiado grande'});
      const data = JSON.parse(body);
      if (!Array.isArray(data.rows)) return json(req, 400, {error: 'formato'});
      await env.DATOS.put('ledger', body);
      return json(req, 200, {ok: true, rows: data.rows.length});
    }
    if (url.pathname === '/api/finanzas/correcciones' && req.method === 'POST') {
      const c = await req.json();
      if (!c?.row?.id || typeof c.cat !== 'string' || c.cat.length > 60) return json(req, 400, {error: 'formato'});
      const list = JSON.parse(await env.DATOS.get('correcciones') || '[]');
      if (list.length > 500) return json(req, 429, {error: 'demasiadas correcciones pendientes'});
      const row = {id: String(c.row.id).slice(0, 200), key: String(c.row.key || '').slice(0, 120), amount: Number(c.row.amount) || 0, eur: Number(c.row.eur) || 0};
      list.push({row, cat: c.cat, learn: c.learn !== false, at: Date.now()});
      await env.DATOS.put('correcciones', JSON.stringify(list));
      return json(req, 200, {ok: true, pending: list.length});
    }
    // Peticiones de corrección escritas desde el móvil: las recoge el Mac para que Claude las revise.
    if (url.pathname === '/api/finanzas/peticiones' && req.method === 'POST') {
      const p = await req.json().catch(() => null);
      if (!p || !['corregir', 'descartar'].includes(p.tipo)) return json(req, 400, {error: 'formato'});
      const list = JSON.parse(await env.DATOS.get('peticiones') || '[]');
      if (list.length > 200) return json(req, 429, {error: 'demasiadas peticiones pendientes'});
      list.push({tipo: p.tipo, who: String(p.who || '').slice(0, 120), key: String(p.key || '').slice(0, 120), amount: Number(p.amount) || 0,
        date: String(p.date || '').slice(0, 10), auto: !!p.auto, texto: String(p.texto || '').slice(0, 500), at: Date.now(),
        importe: Number.isFinite(Number(p.importe)) && p.importe !== null ? Math.max(-1e6, Math.min(1e6, Number(p.importe))) : null,
        fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(p.fecha || '')) ? p.fecha : null});
      await env.DATOS.put('peticiones', JSON.stringify(list));
      return json(req, 200, {ok: true});
    }
    if (url.pathname === '/api/finanzas/peticiones' && req.method === 'GET') {
      if (role !== 'mac') return json(req, 403, {error: 'solo el Mac'});
      return json(req, 200, JSON.parse(await env.DATOS.get('peticiones') || '[]'));
    }
    if (url.pathname === '/api/finanzas/peticiones' && req.method === 'DELETE') {
      if (role !== 'mac') return json(req, 403, {error: 'solo el Mac'});
      const until = Number(url.searchParams.get('hasta')) || 0;
      await env.DATOS.put('peticiones', JSON.stringify(JSON.parse(await env.DATOS.get('peticiones') || '[]').filter(x => x.at > until)));
      return json(req, 200, {ok: true});
    }
    if (url.pathname === '/api/finanzas/correcciones' && req.method === 'GET') {
      if (role !== 'mac') return json(req, 403, {error: 'solo el Mac'});
      return json(req, 200, JSON.parse(await env.DATOS.get('correcciones') || '[]'));
    }
    if (url.pathname === '/api/finanzas/correcciones' && req.method === 'DELETE') {
      if (role !== 'mac') return json(req, 403, {error: 'solo el Mac'});
      const until = Number(url.searchParams.get('hasta')) || 0;
      const list = JSON.parse(await env.DATOS.get('correcciones') || '[]').filter(x => x.at > until);
      await env.DATOS.put('correcciones', JSON.stringify(list));
      return json(req, 200, {ok: true, pending: list.length});
    }
    return json(req, 405, {error: 'método no permitido'});
  },
};
