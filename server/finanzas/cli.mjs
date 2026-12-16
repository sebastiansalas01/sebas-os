#!/usr/bin/env node
// SEBAS OS · Finanzas desde el Mac.
//   node server/finanzas/cli.mjs sync        correcciones del móvil → Wise → categorías → nube → KLIMB
//   node server/finanzas/cli.mjs build       solo recalcula el libro local
//   node server/finanzas/cli.mjs auto        lo que corre launchd cada 30 min (Wise como mucho cada 5 h)
//   node server/finanzas/cli.mjs pedidos     móviles que piden acceso · aprobar [id] lo aprueba
//   node server/finanzas/cli.mjs codigo      código de 6 cifras para activar el móvil (10 min)
//   node server/finanzas/cli.mjs vincular    copia la clave del móvil al portapapeles (para pegarla en Sebas OS)
//   node server/finanzas/cli.mjs resumen [AAAA-MM]
import {spawnSync} from 'node:child_process';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {F, CONFIG, build, absorb, readJson} from './build.mjs';
import {writeFile, mkdir} from 'node:fs/promises';
import {exportKlimb} from './klimb.mjs';
import {actividad} from './actividad.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

async function cloud() {
  const c = await readJson(resolve(CONFIG, 'cloud.json'), null);
  if (!c?.url || !c.macKey) throw Error('Falta ' + resolve(CONFIG, 'cloud.json'));
  const call = async (path, init = {}) => {
    const r = await fetch(c.url + path, {...init, headers: {Authorization: 'Bearer ' + c.macKey, 'Content-Type': 'application/json', ...(init.headers || {})}});
    if (!r.ok) throw Error(`Nube ${init.method || 'GET'} ${path}: ${r.status}`);
    return r.json();
  };
  return {c, call};
}

function eur(n) { return (n < 0 ? '-' : '') + Math.abs(n).toLocaleString('es-ES', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' €'; }

function printSummary(rows, m) {
  const s = F.summary(rows, m);
  console.log(`\n${m || 'Todo'} · entra ${eur(s.income)} · sale ${eur(s.spend)} · queda ${eur(s.net)}`);
  for (const c of s.cats.slice(0, 12)) console.log(`  ${c.icon} ${c.name.padEnd(30)} ${eur(c.total).padStart(12)}  (${c.n})`);
}

const [cmd = 'sync', arg] = process.argv.slice(2);
try {
  if (cmd === 'build') {
    const o = await build();
    console.log('Libro: ' + o.rows.length + ' movimientos.');
  } else if (cmd === 'resumen') {
    const o = await build();
    printSummary(o.rows, arg || F.months(o.rows)[0]);
  } else if (cmd === 'vincular') {
    const c = await readJson(resolve(CONFIG, 'cloud.json'), null);
    spawnSync('pbcopy', {input: c.appKey});
    console.log('Clave del móvil copiada al portapapeles. Pégala en Sebas OS → Finanzas → Vincular.');
    console.log('Dirección del servicio: ' + c.url);
  } else if (cmd === 'pedidos' || cmd === 'aprobar') {
    // pedidos: móviles que piden acceso (últimos 15 min). aprobar [id]: aprueba ese o el más reciente.
    const {call} = await cloud();
    const list = await call('/api/emparejar/pedidos');
    for (const p of list) console.log(`${p.id} · hace ${Math.round((Date.now() - p.at) / 1000)} s · ${p.ua}`);
    if (!list.length) console.log('Ningún móvil pidiendo acceso.');
    if (cmd === 'aprobar') {
      const id = arg || list[0]?.id;
      if (!id) process.exit(1);
      await call('/api/emparejar/aprobar', {method: 'POST', body: JSON.stringify({id})});
      console.log('Aprobado: ' + id);
    }
  } else if (cmd === 'codigo') {
    const {call} = await cloud();
    const r = await call('/api/emparejar', {method: 'POST', body: '{}'});
    console.log(`Código para Sebas OS → Finanzas: ${r.code} (vale ${r.minutos} minutos, una sola vez)`);
  } else if (cmd === 'auto') {
    // launchd cada minuto. Sincroniza cada 10 min (Wise solo si hace más de 5 h: PSD2, máx. 4 automáticas al día)
    // y al momento cuando deslizas hacia abajo en el móvil (entonces Wise sí, porque estás delante).
    const {DEFAULT_STATE} = await import('../banking/store.mjs');
    const st = await readJson(DEFAULT_STATE, {});
    const AUTO = resolve(process.env.HOME, '.local/share/sebas-os/finanzas/auto-state.json');
    const me = await readJson(AUTO, {});
    let pedido = null;
    try { pedido = await (await cloud()).call('/api/finanzas/actualizar'); } catch { /* sin red */ }
    const want = !!(pedido?.at && pedido.at > (me.lastPedido || 0));
    const due = Date.now() - (me.lastRun || 0) > 9.5 * 60e3;
    if (want || due) {
      const wise = want ? Date.now() - (st.lastSync || 0) > 60e3 : !st.lastSync || Date.now() - st.lastSync > 5 * 3600e3;
      const env = {...process.env};
      if (want && pedido.ip) { env.SEBAS_PSU_IP = pedido.ip; env.SEBAS_PSU_UA = pedido.ua || ''; }
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'sync', ...(wise ? [] : ['--sin-wise'])], {encoding: 'utf8', env});
      console.log(new Date().toISOString() + (want ? ' pedido del móvil ·' : '') + (wise ? ' con Wise · ' : ' · ') + (r.stdout || '').split('\n')[0] + (r.stderr ? ' · ' + r.stderr.trim() : ''));
      if (want) { me.lastPedido = pedido.at; try { await (await cloud()).call('/api/finanzas/actualizar', {method: 'DELETE'}); } catch { /* se limpia solo */ } }
      me.lastRun = Date.now();
      await writeFile(AUTO, JSON.stringify(me), {mode: 0o600});
      process.exitCode = r.status || 0;
    }
  } else if (cmd === 'sync') {
    const {call} = await cloud();
    // 1. Correcciones hechas en el móvil → reglas aprendidas.
    const pending = await call('/api/finanzas/correcciones');
    const learned = await absorb(pending);
    if (pending.length) await call('/api/finanzas/correcciones?hasta=' + Math.max(...pending.map(p => p.at)), {method: 'DELETE'});
    // 1b. Peticiones de corrección de "próximos pagos" → bandeja privada para que Claude las revise.
    let pets = 0;
    try {
      const nuevas = await call('/api/finanzas/peticiones');
      if (nuevas.length) {
        const bandeja = resolve(CONFIG, 'peticiones.json'), descPath = resolve(CONFIG, 'descartados.json');
        const prev = await readJson(bandeja, []);
        await writeFile(bandeja, JSON.stringify([...prev, ...nuevas.map(x => ({...x, estado: 'pendiente'}))], null, 2), {mode: 0o600});
        const desc = new Set(await readJson(descPath, []));
        for (const x of nuevas) if (x.tipo === 'descartar' && x.key) desc.add(x.key);
        // Importes y fechas corregidos desde el móvil: se aplican a tu lista privada.
        const fijosPath = resolve(CONFIG, 'fijos.json'), proxPath = resolve(CONFIG, 'proximos.json');
        const fijos = await readJson(fijosPath, []), prox = await readJson(proxPath, []);
        for (const x of nuevas) {
          if (x.tipo !== 'corregir' || (x.importe == null && !x.fecha)) continue;
          const f = x.key.startsWith('fijo:') && fijos.find(y => 'fijo:' + y.who === x.key);
          if (f && x.importe != null) { Object.assign(f, {amount: Math.abs(x.importe), currency: 'EUR'}); delete f.media; }
          const p = x.key.startsWith('conf:') && prox.find(y => 'conf:' + y.who === x.key);
          if (p) { if (x.importe != null) { p.amount = x.importe; delete p.porConfirmar; } if (x.fecha) p.date = x.fecha; }
          if (x.key.startsWith('hab:') && x.importe != null) { const hp = resolve(CONFIG, 'habitual.json'), h = await readJson(hp, {}); h[x.key.slice(4)] = Math.abs(x.importe); await writeFile(hp, JSON.stringify(h, null, 2), {mode: 0o600}); }
          x.estado = 'aplicada';
        }
        await writeFile(fijosPath, JSON.stringify(fijos, null, 2), {mode: 0o600});
        await writeFile(proxPath, JSON.stringify(prox, null, 2), {mode: 0o600});
        await writeFile(descPath, JSON.stringify([...desc], null, 2), {mode: 0o600});
        await call('/api/finanzas/peticiones?hasta=' + Math.max(...nuevas.map(x => x.at)), {method: 'DELETE'});
        pets = nuevas.length;
        const t = nuevas.map(x => x.who).join(', ').replace(/["\\]/g, '').slice(0, 120);
        spawnSync('osascript', ['-e', `display notification "${t}" with title "Sebas OS · ${pets} corrección(es) para Claude"`]);
      }
    } catch (e) { console.error('Peticiones: ' + e.message); }
    // 2. Movimientos nuevos de Wise (solo lectura).
    if (!process.argv.includes('--sin-wise')) {
      const r = spawnSync(process.execPath, [resolve(REPO, 'server/banking/cli.mjs'), 'sync', '--days', '30'], {encoding: 'utf8'});
      if (r.status !== 0) console.error('Wise no sincronizó: ' + (r.stderr || r.stdout).trim().split('\n').pop());
    }
    // 3. Categorías y tipos de cambio.
    const o = await build();
    // 4. A la nube privada (para el móvil).
    const up = await call('/api/finanzas', {method: 'PUT', body: JSON.stringify(o)});
    // 5. Gastos de KLIMB a la app de KLIMB.
    const k = await exportKlimb(o.rows);
    // 6. Horas activas de KLIMB (sesiones de Claude) → Sebas OS.
    let horas = '';
    try { const a = await actividad(); await call('/api/actividad', {method: 'PUT', body: JSON.stringify(a)}); horas = ` · KLIMB hoy: ${((a.dias[0]?.minutos || 0) / 60).toFixed(1)} h`; }
    catch (e) { horas = ' · horas KLIMB: ' + e.message; }
    // 7. Copia de la app del móvil también en el Mac (una por día, privada).
    let copia = '';
    try {
      const b = await call('/api/respaldo');
      if (b?.data) {
        const dir = resolve(process.env.HOME, '.local/share/sebas-os/finanzas/respaldo-movil');
        await mkdir(dir, {recursive: true, mode: 0o700});
        await writeFile(resolve(dir, String(b.at || new Date().toISOString()).slice(0, 10) + '.json'), JSON.stringify(b), {mode: 0o600});
        copia = ' · copia del móvil: ' + String(b.at || '').slice(0, 16);
      }
    } catch (e) { copia = ' · copia del móvil: ' + e.message; }
    console.log(`Correcciones aprendidas: ${learned} · peticiones nuevas: ${pets} · movimientos: ${up.rows} · KLIMB: ${k.written} movimientos de Wise (${k.file ? 'actualizado' : 'sin archivo'})${horas}${copia}`);
    printSummary(o.rows, F.months(o.rows)[0]);
  } else {
    console.log('Uso: sync | build | resumen [AAAA-MM] | pedidos | aprobar [id] | codigo | vincular');
  }
} catch (e) {
  console.error('Error: ' + e.message);
  process.exitCode = 1;
}
