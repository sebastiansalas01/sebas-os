// SEBAS OS · Finanzas en el Mac: junta Wise + reglas aprendidas + tipos de cambio y genera el libro.
// Todo lo privado vive fuera del repo:
//   ~/.config/sebas-os/finanzas/learned.json    reglas aprendidas (comercio → categoría)
//   ~/.config/sebas-os/finanzas/overrides.json  correcciones de un solo movimiento
//   ~/.local/share/sebas-os/finanzas/           tipos de cambio y libro generado
import {readFile, writeFile, mkdir, rename, chmod} from 'node:fs/promises';
import {homedir} from 'node:os';
import {resolve, dirname} from 'node:path';
import {createRequire} from 'node:module';
import {DEFAULT_STATE} from '../banking/store.mjs';

const require = createRequire(import.meta.url);
export const F = require('../../finanzas-core.js');

export const CONFIG = resolve(homedir(), '.config/sebas-os/finanzas');
export const DATA = resolve(homedir(), '.local/share/sebas-os/finanzas');

export async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

export async function writeJson(path, value) {
  await mkdir(dirname(path), {recursive: true, mode: 0o700});
  const tmp = path + '.tmp';
  await writeFile(tmp, JSON.stringify(value, null, 1), {mode: 0o600});
  await rename(tmp, path);
  await chmod(path, 0o600);
}

// Tipos de cambio: BCE (frankfurter) para las divisas que publica; las demás se sacan de las
// conversiones reales hechas en Wise, y si no hay, del último cambio público.
export async function rates(transactions, {fetcher = fetch, today = new Date().toISOString().slice(0, 10)} = {}) {
  const cachePath = resolve(DATA, 'rates.json');
  const cache = await readJson(cachePath, {});
  const all = Object.values(transactions || {}).flat();
  const currencies = [...new Set(all.map(t => t.transaction_amount?.currency).filter(c => c && c !== 'EUR'))];
  const dates = all.map(t => t.booking_date).filter(Boolean).sort();
  if (!currencies.length || !dates.length) return cache;
  const from = dates[0];

  const ecb = new Set();
  try {
    const r = await fetcher(`https://api.frankfurter.app/${from}..${today}?from=EUR&to=${currencies.join(',')}`);
    if (r.ok) {
      const body = await r.json();
      for (const [day, row] of Object.entries(body.rates || {})) for (const [cur, v] of Object.entries(row)) { (cache[cur] ||= {})[day] = v; ecb.add(cur); }
    }
  } catch { /* sin red: se usa la caché */ }

  // Divisas que el BCE no publica (p. ej. UAH): conversiones reales de Wise, "Converted 172.13 EUR to 8,350.00 UAH".
  for (const t of all) {
    const m = /Converted ([\d,.]+) EUR to ([\d,.]+) ([A-Z]{3})/.exec((t.remittance_information || []).join(' '));
    if (!m || ecb.has(m[3])) continue;
    const eur = Number(m[1].replace(/,/g, '')), other = Number(m[2].replace(/,/g, ''));
    if (eur > 0 && other > 0) (cache[m[3]] ||= {})[t.booking_date] = other / eur;
  }

  for (const cur of currencies.filter(c => !cache[c] || !Object.keys(cache[c]).length)) {
    try {
      const r = await fetcher('https://open.er-api.com/v6/latest/EUR');
      if (r.ok) { const b = await r.json(); if (b.rates?.[cur]) (cache[cur] ||= {})[today] = b.rates[cur]; }
    } catch { /* sin red */ }
  }
  await writeJson(cachePath, cache);
  return cache;
}

// Lo que sabe la app de KLIMB: sus pagos fijos y lo que Shopify tiene pendiente de pagarte.
// Ruta configurable en ~/.config/sebas-os/finanzas/klimb.json → {"resumen": "/ruta/app-resumen.json"}.
async function klimbInfo(rows) {
  const cfg = await readJson(resolve(CONFIG, 'klimb.json'), {});
  const file = cfg.resumen || resolve(homedir(), 'KLIMB-Ecom/marca/ines-sevilla/servicio/app-resumen.json');
  const e = (await readJson(file, {}))?.empresa;
  if (!e) return {fijos: [], cobro: null};
  const keyFor = name => {
    const w = String(name).toLowerCase().split(/\s+/).find(x => x.length > 3 && !['mentoría', 'mentoria'].includes(x));
    return w ? rows.find(r => r.eur < 0 && (r.key.includes(w) || r.merchant.toLowerCase().includes(w)))?.key || "" : "";
  };
  const fijos = (e.fijos?.items || []).map(x => {
    const dia = Number(String(x.cobro || '').split('-')[0]);
    const mentor = /mentor/i.test(x.que);
    return {who: x.que, amount: Number(x.eur), currency: 'EUR', eur: Number(x.eur), dia, cat: mentor ? 'klimb.mentoria' : 'klimb.suscripciones', key: keyFor(x.que), fuente: 'KLIMB'};
  }).filter(x => x.amount > 0 && x.dia >= 1 && x.dia <= 31);
  const c = e.cobros || {};
  let cobro = null;
  if (Number(c.pendiente) > 0) {
    // Fecha: Shopify paga por tandas; usamos el ritmo de los pagos anteriores (o una semana si solo hay uno).
    const pagos = (c.pagos || []).map(x => x.fecha).filter(Boolean).sort();
    const gaps = pagos.slice(1).map((d, i) => (Date.parse(d) - Date.parse(pagos[i])) / 864e5);
    const step = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : 7;
    const today = new Date().toISOString().slice(0, 10), tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    let date = pagos.length ? new Date(Date.parse(pagos.at(-1)) + step * 864e5).toISOString().slice(0, 10) : tomorrow;
    if (date <= today) date = tomorrow;
    cobro = {who: 'Shopify · ventas de KLIMB', amount: Number(c.pendiente), date, fuente: 'la app de KLIMB',
      note: (c.pendiente_nota || '') + (c.actualizado ? ` Actualizado por KLIMB el ${String(c.actualizado).slice(0, 16).replace('T', ' ')}.` : ''), fechaAprox: true};
  }
  return {fijos, cobro};
}

// Fijos que salen de tu gasto real: media mensual de los últimos 90 días.
// {media: {cat}} → todo lo de esa categoría, sin compras sueltas de más de 150 €.
// {media: {key, excluir}} → los pagos a ese comercio, sin los de importe `excluir` (p. ej. el alquiler).
function withMedia(x, rows) {
  if (!x.media) return x;
  const since = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const l = rows.filter(r => r.date >= since && r.eur < 0 && !r.parent || (r.parent && x.media.cat && r.date >= since && r.eur < 0));
  let total = 0, n = 0;
  if (x.media.cat) {
    for (const r of l) if (r.cat === x.media.cat && !(r.eur < -150 && !r.parent)) total -= r.eur;
    for (const r of rows) if (r.date >= since && r.cat === x.media.cat && r.eur > 0) total -= r.eur; // devoluciones
    const first = rows.filter(r => r.date >= since).map(r => r.date).sort()[0] || since;
    n = Math.max(1, (Date.now() - Date.parse(first)) / (30.4 * 864e5));
  } else {
    const p = l.filter(r => r.key === x.media.key && Math.abs(r.amount) !== x.media.excluir);
    total = p.reduce((a, r) => a - r.eur, 0); n = Math.max(1, p.length);
  }
  return {...x, amount: Math.round(total / n * 100) / 100, currency: 'EUR', calculado: true};
}

// Los cargos que son un gasto fijo tuyo llevan su nombre (p. ej. «Apple.com/bill» de 2,99 € → «iCloud»).
// Empareja por comercio y, como varias suscripciones se cobran por el mismo comercio (Apple), también por importe (±5 %).
export function nameFijos(rows, fijos) {
  const list = fijos.filter(f => f && f.key && f.who && Number(f.amount) > 0 && !f.presupuesto);
  for (const r of rows) {
    if (!(r.amount < 0) || r.parent || !r.key) continue;
    const hits = list.filter(f => (r.key === f.key || r.key.startsWith(f.key + ' '))
      && (f.currency || 'EUR') === r.currency && Math.abs(Math.abs(r.amount) - Number(f.amount)) <= Math.max(0.05 * Number(f.amount), 0.01));
    if (hits.length === 1) { r.fijo = hits[0].who; r.orig = r.merchant; r.merchant = hits[0].who; }
  }
  return rows;
}

export async function build({statePath = DEFAULT_STATE, fetcher = fetch} = {}) {
  const state = await readJson(statePath, {transactions: {}, accounts: {}});
  const learned = await readJson(resolve(CONFIG, 'learned.json'), {});
  const overrides = await readJson(resolve(CONFIG, 'overrides.json'), {});
  const r = await rates(state.transactions, {fetcher});
  const rows = F.ledger(state.transactions, {learned, overrides, rates: r, accounts: state.accounts});
  const kl = await klimbInfo(rows);
  nameFijos(rows, await readJson(resolve(CONFIG, 'fijos.json'), []));
  const out = {
    version: 1, generated: new Date().toISOString(), lastSync: state.lastSync || null,
    accounts: Object.entries(state.accounts || {}).map(([uid, a]) => {
      const b = state.balances?.[uid];
      const today = new Date().toISOString().slice(0, 10);
      return {currency: a.currency, product: a.product || '', balance: b ? b.amount : null,
        eur: b ? (F.toEur(b.amount, b.currency, today, r) ?? null) : null, at: b ? new Date(b.at).toISOString() : null};
    }),
    learnedCount: Object.keys(learned).length,
    // Cobros/pagos confirmados que guardas en privado (~/.config/sebas-os/finanzas/proximos.json).
    // Tus pagos fijos de verdad (lista privada en ~/.config/sebas-os/finanzas/fijos.json), ya en euros.
    fijos: [...kl.fijos, ...(await readJson(resolve(CONFIG, 'fijos.json'), []))
      .filter(x => !kl.fijos.some(k => k.who.toLowerCase() === String(x.who).toLowerCase()))].map(x => withMedia(x, rows))
      .filter(x => x && x.who && Number(x.amount) > 0 && (x.presupuesto || (x.dia >= 1 && x.dia <= 31))).map(x => {
      const today = new Date().toISOString().slice(0, 10);
      return {...x, eur: x.currency === 'EUR' ? Number(x.amount) : (F.toEur(Number(x.amount), x.currency, today, r) ?? null)};
    }),
    habitual: await readJson(resolve(CONFIG, 'habitual.json'), {}),
    descartados: (await readJson(resolve(CONFIG, 'descartados.json'), [])).map(String),
    proximos: [...(kl.cobro ? [kl.cobro] : []), ...(await readJson(resolve(CONFIG, 'proximos.json'), []))
      .filter(x => !(kl.cobro && /^shopify/i.test(x.who)))
      // Si ya llegó o ya se pagó (movimiento parecido ±6 días, mismo sentido), se quita solo.
      .filter(x => !(x.match && rows.some(r => r.eur != null && Math.sign(r.eur) === Math.sign(Number(x.amount) || 1)
        && (r.merchant + ' ' + r.key).toLowerCase().includes(String(x.match).toLowerCase())
        && Math.abs(Date.parse(r.date) - Date.parse(x.date)) <= 6 * 864e5)))].filter(x => x && x.who && (Number(x.amount) || x.porConfirmar) && /^\d{4}-\d{2}-\d{2}$/.test(x.date)),
    rows,
  };
  await writeJson(resolve(DATA, 'ledger.json'), out);
  return out;
}

// Mete correcciones que llegan del móvil y las convierte en reglas aprendidas.
export async function absorb(corrections = []) {
  const learnedPath = resolve(CONFIG, 'learned.json'), overridesPath = resolve(CONFIG, 'overrides.json');
  let state = {learned: await readJson(learnedPath, {}), overrides: await readJson(overridesPath, {})};
  let n = 0;
  for (const c of corrections) {
    if (!c?.row || !F.BY_ID[c.cat]) continue;
    state = F.recategorize(state, c.row, c.cat, {learn: c.learn !== false});
    n++;
  }
  if (n) { await writeJson(learnedPath, state.learned); await writeJson(overridesPath, state.overrides); }
  return n;
}
