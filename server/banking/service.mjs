// Servicio local de la integración bancaria: inicia la autorización, recibe el
// callback y descarga movimientos a mano. Escucha solo en 127.0.0.1.
import {createServer} from 'node:http';
import {createServer as createTlsServer} from 'node:https';
import {mergeTransactions, verificationReport} from './verify.mjs';

const STATE_TTL_MS = 30 * 60 * 1000;
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

export class BankingService {
  constructor({client, store, redirectUrl, clock = Date.now}) {
    Object.assign(this, {client, store, redirectUrl, clock});
  }

  async findAspsp(country, name = 'Wise') {
    const list = await this.client.aspsps(country);
    const wanted = name.toLowerCase();
    const match = list.find(a => a.name.toLowerCase() === wanted) || list.find(a => a.name.toLowerCase().includes(wanted));
    if (!match) throw Error('No aparece "' + name + '" entre los bancos de ' + country + ' en Enable Banking.');
    return match;
  }

  async start({country, name = 'Wise'}) {
    if (!/^[A-Z]{2}$/.test(country || '')) throw Error('País no válido.');
    const aspsp = await this.findAspsp(country, name);
    const auth = await this.client.startAuth({aspsp, redirectUrl: this.redirectUrl});
    const state = await this.store.load();
    for (const [k, v] of Object.entries(state.pending)) if (this.clock() - v.created > STATE_TTL_MS) delete state.pending[k];
    state.pending[auth.state] = {created: this.clock(), aspsp: {name: aspsp.name, country: aspsp.country}};
    await this.store.save(state);
    return auth.url;
  }

  async callback(params) {
    const state = await this.store.load();
    const key = params.get('state') || '';
    const pending = state.pending[key];
    delete state.pending[key];
    await this.store.save(state);
    if (params.get('error')) throw Error('La autorización no se completó: ' + params.get('error'));
    if (!pending || this.clock() - pending.created > STATE_TTL_MS) throw Error('La autorización caducó o no la inició este servicio.');
    const code = params.get('code');
    if (!code) throw Error('Falta el código de autorización.');
    const session = await this.client.createSession(code);
    const fresh = await this.store.load();
    fresh.sessions = fresh.sessions.filter(s => s.id !== session.session_id);
    fresh.sessions.push({id: session.session_id, aspsp: pending.aspsp, created: this.clock(), validUntil: session.access?.valid_until || null});
    for (const a of session.accounts || []) {
      fresh.accounts[a.uid] = {session: session.session_id, currency: a.currency || null, type: a.cash_account_type || null, product: a.product || null, hash: a.identification_hash || null};
    }
    await this.store.save(fresh);
    return {accounts: (session.accounts || []).length, currencies: [...new Set((session.accounts || []).map(a => a.currency).filter(Boolean))].sort()};
  }

  // Descarga manual de movimientos. No hay sincronización automática todavía.
  async sync({days = 90} = {}) {
    const state = await this.store.load();
    const dateFrom = new Date(this.clock() - days * 86400000).toISOString().slice(0, 10);
    for (const uid of Object.keys(state.accounts)) {
      const list = await this.client.transactions(uid, {dateFrom});
      state.transactions[uid] = mergeTransactions(state.transactions[uid], list);
      // Saldo (solo lectura). Si el banco no lo da, se conserva el último conocido.
      try {
        const bal = typeof this.client.balances === 'function' ? await this.client.balances(uid) : [];
        const pick = ['CLAV', 'ITAV', 'XPCD', 'ITBD', 'CLBD'].map(t => bal.find(b => b.balance_type === t)).find(Boolean) || bal[0];
        const amt = Number(pick?.balance_amount?.amount);
        if (pick && Number.isFinite(amt)) (state.balances ||= {})[uid] = {amount: amt, currency: pick.balance_amount.currency, at: this.clock()};
      } catch { /* saldo no disponible */ }
    }
    state.lastSync = this.clock();
    await this.store.save(state);
    return verificationReport(state);
  }

  async status() {
    const state = await this.store.load();
    const byCurrency = {};
    for (const a of Object.values(state.accounts)) byCurrency[a.currency || '?'] = (byCurrency[a.currency || '?'] || 0) + 1;
    return {sessions: state.sessions.length, accounts: Object.keys(state.accounts).length, byCurrency, lastSync: state.lastSync || null, autoSync: false};
  }

  async revoke() {
    const state = await this.store.load();
    for (const s of state.sessions) await this.client.closeSession(s.id);
    state.sessions = [];
    await this.store.save(state);
  }
}

const page = (title, body) => '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SEBAS OS · ' + esc(title) + '</title>'
  + '<style>body{font:16px -apple-system,system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 20px;color:#111}a.b{display:inline-block;background:#111;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none}code{background:#f2f2f2;padding:2px 6px;border-radius:4px}</style>'
  + '<body><h1>' + esc(title) + '</h1>' + body + '</body></html>';

export function createBankingServer({service, port, country = 'GB', mockBank = null, tls = null, extraHosts = []}) {
  // extraHosts: el subdominio propio del retorno (p. ej. banca.inessevilla.com:8790), que resuelve a 127.0.0.1.
  const allowedHosts = new Set(['localhost:' + port, '127.0.0.1:' + port, ...extraHosts]);
  const handler = async (req, res) => {
    const headers = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"};
    const html = (status, title, body) => { res.writeHead(status, {...headers, 'Content-Type': 'text/html; charset=utf-8'}); res.end(page(title, body)); };
    // Evita DNS rebinding: solo se atiende a localhost.
    if (!allowedHosts.has(req.headers.host || '')) return html(403, 'No permitido', '<p>Este servicio solo atiende a localhost.</p>');
    if (req.method !== 'GET') return html(405, 'No permitido', '<p>Método no permitido.</p>');
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/') {
        const s = await service.status();
        return html(200, 'Wise · solo lectura', '<p>Sesiones: ' + s.sessions + ' · Cuentas: ' + s.accounts + ' · ' + esc(Object.entries(s.byCurrency).map(([c, n]) => c + ' ' + n).join(', ') || 'sin cuentas') + '</p><p>Sincronización automática: desactivada.</p><p><a class="b" href="/start?country=' + esc(country) + '">Conectar Wise</a></p>');
      }
      if (url.pathname === '/start') {
        const target = await service.start({country: (url.searchParams.get('country') || country).toUpperCase(), name: url.searchParams.get('aspsp') || 'Wise'});
        res.writeHead(302, {...headers, Location: target}); return res.end();
      }
      if (url.pathname === '/callback') {
        const r = await service.callback(url.searchParams);
        return html(200, 'Wise conectado', '<p>Autorización recibida. Cuentas: ' + r.accounts + ' (' + esc(r.currencies.join(', ') || 'sin divisa') + ').</p><p>Puedes cerrar esta pestaña.</p>');
      }
      if (url.pathname === '/status') { res.writeHead(200, {...headers, 'Content-Type': 'application/json'}); return res.end(JSON.stringify(await service.status())); }
      if (mockBank && url.pathname === '/mock-bank') return mockBank(url, res, headers);
      return html(404, 'No encontrado', '<p>Ruta no disponible.</p>');
    } catch (e) {
      return html(400, 'No se pudo completar', '<p>' + esc(e.message) + '</p>');
    }
  };
  // Enable Banking solo acepta redirecciones https: con tls se sirve por https://localhost.
  return tls ? createTlsServer(tls, handler) : createServer(handler);
}
