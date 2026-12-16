// Cliente de solo lectura para Enable Banking (AIS). No incluye pagos.
// La clave privada se lee del disco local; nunca se registra ni se devuelve.
import {createSign, randomBytes} from 'node:crypto';
import {readFile, stat} from 'node:fs/promises';

export const API_BASE = 'https://api.enablebanking.com';
const JWT_TTL_SECONDS = 3600; // máximo permitido por Enable Banking: 86400

const b64url = value => Buffer.from(value).toString('base64url');

export function signJwt({appId, privateKey, now = Date.now(), ttl = JWT_TTL_SECONDS}) {
  if (!appId) throw Error('Falta el ID de la aplicación de Enable Banking.');
  if (!privateKey) throw Error('Falta la clave privada.');
  if (ttl > 86400) throw Error('El token no puede durar más de 24 horas.');
  const iat = Math.floor(now / 1000);
  const header = b64url(JSON.stringify({typ: 'JWT', alg: 'RS256', kid: appId}));
  const payload = b64url(JSON.stringify({iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat, exp: iat + ttl}));
  const signature = createSign('RSA-SHA256').update(header + '.' + payload).sign(privateKey).toString('base64url');
  return header + '.' + payload + '.' + signature;
}

// Comprueba que la clave privada no sea legible por otros usuarios antes de usarla.
export async function loadPrivateKey(path) {
  const info = await stat(path);
  if ((info.mode & 0o077) !== 0) throw Error('La clave privada tiene permisos demasiado abiertos; usa chmod 600.');
  return readFile(path, 'utf8');
}

// Solo estas rutas existen en el cliente. Los pagos no están implementados a propósito.
const ALLOWED = [
  ['GET', /^\/application$/],
  ['GET', /^\/aspsps$/],
  ['POST', /^\/auth$/],
  ['POST', /^\/sessions$/],
  ['GET', /^\/sessions\/[\w-]+$/],
  ['DELETE', /^\/sessions\/[\w-]+$/],
  ['GET', /^\/accounts\/[\w-]+\/(details|balances|transactions)$/],
];
export function isReadOnlyRoute(method, path) {
  return ALLOWED.some(([m, re]) => m === method && re.test(path));
}

export class EnableBankingClient {
  constructor({appId, privateKey, fetcher = globalThis.fetch, base = API_BASE, clock = Date.now}) {
    Object.assign(this, {appId, privateKey, fetcher, base, clock});
  }

  async request(method, path, {query, body} = {}) {
    if (!isReadOnlyRoute(method, path)) throw Error('Ruta no permitida en modo solo lectura: ' + method + ' ' + path);
    const url = new URL(this.base + path);
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    const headers = {Authorization: 'Bearer ' + signJwt({appId: this.appId, privateKey: this.privateKey, now: this.clock()}), Accept: 'application/json'};
    if (body) headers['Content-Type'] = 'application/json';
    // Si la consulta la pide el usuario desde el móvil, se avisa al banco de que está delante (PSD2).
    const env = globalThis.process?.env || {};
    if (env.SEBAS_PSU_IP && path.startsWith('/accounts/')) { headers['Psu-Ip-Address'] = env.SEBAS_PSU_IP; if (env.SEBAS_PSU_UA) headers['Psu-User-Agent'] = env.SEBAS_PSU_UA; }
    const res = await this.fetcher(url.toString(), {method, headers, body: body ? JSON.stringify(body) : undefined});
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      const err = Error('Enable Banking respondió ' + res.status + (data?.code ? ' (' + data.code + ')' : '') + (data?.message ? ': ' + data.message : ''));
      err.status = res.status; err.code = data?.code || data?.error;
      throw err;
    }
    return data;
  }

  application() { return this.request('GET', '/application'); }
  aspsps(country, psuType = 'personal') { return this.request('GET', '/aspsps', {query: {country, psu_type: psuType}}).then(r => r.aspsps || []); }

  // Arranca la autorización. Solo pide cuentas, saldos y movimientos.
  async startAuth({aspsp, redirectUrl, state = randomBytes(24).toString('base64url'), days = 90, language = 'es'}) {
    const maxSeconds = Number(aspsp.maximum_consent_validity) || days * 86400;
    const seconds = Math.min(days * 86400, maxSeconds) - 60;
    const validUntil = new Date(this.clock() + seconds * 1000).toISOString();
    const res = await this.request('POST', '/auth', {body: {
      access: {valid_until: validUntil, balances: true, transactions: true},
      aspsp: {name: aspsp.name, country: aspsp.country},
      state, redirect_url: redirectUrl, psu_type: 'personal', language,
    }});
    if (!res?.url) throw Error('Enable Banking no devolvió la dirección de autorización.');
    return {url: res.url, state, validUntil, authorizationId: res.authorization_id};
  }

  createSession(code) { return this.request('POST', '/sessions', {body: {code}}); }
  session(id) { return this.request('GET', '/sessions/' + id); }
  closeSession(id) { return this.request('DELETE', '/sessions/' + id); }
  details(uid) { return this.request('GET', '/accounts/' + uid + '/details'); }
  balances(uid) { return this.request('GET', '/accounts/' + uid + '/balances').then(r => r.balances || []); }

  // Sigue la paginación hasta que continuation_key sea null, aunque una página venga vacía.
  async transactions(uid, {dateFrom, dateTo, maxPages = 200} = {}) {
    const all = [];
    let key = null;
    for (let page = 0; page < maxPages; page++) {
      const res = await this.request('GET', '/accounts/' + uid + '/transactions', {query: {date_from: dateFrom, date_to: dateTo, continuation_key: key}});
      all.push(...(res.transactions || []));
      key = res.continuation_key || null;
      if (!key) return all;
    }
    throw Error('Demasiadas páginas de movimientos; se detuvo para no quedar en bucle.');
  }
}
