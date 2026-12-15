const {test} = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const F = require('../finanzas-core.js');

let n = 0;
function tx({amount, cur = 'EUR', out = true, code = 'CARD', info = [], party = null, date = '2026-12-10', ref = null}) {
  n++;
  return {
    entry_reference: '1.' + (ref || code + '-' + n), reference_number: ref || code + '-' + n,
    transaction_amount: {amount: String(amount), currency: cur}, credit_debit_indicator: out ? 'DBIT' : 'CRDT', status: 'BOOK',
    booking_date: date, bank_transaction_code: {code}, remittance_information: info,
    creditor: {name: out ? party : null}, debtor: {name: out ? null : party},
  };
}
const card = (merchant, amount, extra = {}) => tx({amount, info: [`CARD-${++n}`, `Card transaction of ${amount} EUR issued by ${merchant}`], ...extra});

test('business payees land in KLIMB and personal ones stay personal', () => {
  const rows = F.ledger([card('Facebk *ABC123 DUBLIN', 50), card('Evolink.ai MONG KOK', 20), card('Silpo LVOV', 12), card('Bolt.eu/o/2610250729 Warsaw', 7),
    tx({amount: 3000, out: false, code: 'TRANSFER', party: 'ACME WORKS SL'})], {learned: {'acme works sl': {cat: 'ingresos.trabajo', dir: 'in'}}});
  const cat = m => rows.find(r => r.merchant.startsWith(m)).cat;
  assert.equal(cat('Facebk'), 'klimb.anuncios');
  assert.equal(cat('Evolink'), 'klimb.suscripciones');
  assert.equal(cat('Silpo'), 'personal.super');
  assert.equal(cat('Bolt'), 'personal.transporte');
  assert.equal(cat('ACME'), 'ingresos.trabajo');
});

test('moves between jars and currency conversions do not count as income or spending', () => {
  const rows = F.ledger([
    tx({amount: 100, code: 'TRANSFER', info: ['BALANCE-1', 'Moved 100.00 EUR to Back-up']}),
    tx({amount: 100, out: false, code: 'TRANSFER', info: ['BALANCE-2', 'Moved 100.00 EUR from EUR']}),
    tx({amount: 50, code: 'CONVERSION', info: ['BALANCE-3', 'Converted 50.00 EUR to 2,400.00 UAH']}),
    card('Silpo LVOV', 10),
  ]);
  assert.deepEqual(rows.filter(r => r.group === 'interno').length, 3);
  const s = F.summary(rows, '2026-12');
  assert.equal(s.spend, 10);
  assert.equal(s.income, 0);
});

test('a Wise fee goes to the same category as its payment', () => {
  const pay = card('Facebk *X DUBLIN', 30, {ref: 'CARD-777'});
  const fee = tx({amount: 0.4, info: ['FEE-CARD-777', 'Wise Charges for: CARD-777'], ref: 'FEE-CARD-777'});
  const rows = F.ledger([pay, fee]);
  const f = rows.find(r => r.merchant === 'Comisión Wise');
  assert.equal(f.cat, 'klimb.anuncios');
});

test('recategorizing learns the merchant for past and future movements, one-offs stay one-off', () => {
  const a = card('Lvivavtodor auth LVIV', 1), b = card('Lvivavtodor auth LVIV', 2, {date: '2026-12-11'}), c = card('Mystery Shop KRAKOW', 9);
  let rows = F.ledger([a, b, c]);
  const row = rows.find(r => r.merchant.startsWith('Lvivavtodor'));
  let st = F.recategorize({}, row, 'personal.compras', {learn: true});
  rows = F.ledger([a, b, c], st);
  assert.ok(rows.filter(r => r.merchant.startsWith('Lvivavtodor')).every(r => r.cat === 'personal.compras' && r.source === 'aprendida'));
  const future = F.ledger([card('Lvivavtodor auth LVIV', 3, {date: '2027-01-02'})], st);
  assert.equal(future[0].cat, 'personal.compras');
  const one = rows.find(r => r.merchant.startsWith('Mystery'));
  st = F.recategorize(st, one, 'klimb.producto', {learn: false});
  assert.equal(F.ledger([c, card('Mystery Shop KRAKOW', 4)], st).filter(r => r.cat === 'klimb.producto').length, 1);
  assert.throws(() => F.recategorize(st, one, 'nope'));
});

test('applyLocal shows a correction at once without touching other merchants', () => {
  const rows = F.ledger([card('Shop A WARSAW', 5), card('Shop A WARSAW', 6), card('Shop B WARSAW', 7)]);
  const out = F.applyLocal(rows, rows.find(r => r.merchant.startsWith('Shop A')), 'personal.compras', true);
  assert.equal(out.filter(r => r.cat === 'personal.compras').length, 2);
});

test('foreign currencies are converted to euros with the nearest earlier rate', () => {
  const rows = F.ledger([card('Silpo LVOV', 480, {}), {...card('Silpo LVOV', 480), transaction_amount: {amount: '480', currency: 'UAH'}}], {rates: {UAH: {'2026-12-01': 48}}});
  assert.equal(rows.find(r => r.currency === 'UAH').eur, -10);
});

test('only KLIMB movements go to the KLIMB app', () => {
  const rows = F.ledger([card('Facebk *Z DUBLIN', 40), card('Silpo LVOV', 12), tx({amount: 900, code: 'TRANSFER', party: 'Some Person'})]);
  const k = F.klimbMovements(rows);
  assert.equal(k.length, 1);
  assert.deepEqual({cat: k[0].cat, tipo: k[0].tipo, eur: k[0].eur}, {cat: 'Anuncios', tipo: 'out', eur: 40});
});

// ---- Servicio privado (worker) con un KV en memoria ----
async function worker() {
  const mod = await import('../server/finanzas/worker/worker.js');
  const kv = new Map();
  const env = {MAC_KEY: 'mac-secret-key-aaaaaaaaaaaaaaaa', APP_KEY: 'app-secret-key-bbbbbbbbbbbbbbbb', DATOS: {get: async k => kv.get(k) ?? null, put: async (k, v) => kv.set(k, v)}};
  const call = (p, {key, method = 'GET', body, origin} = {}) => mod.default.fetch(new Request('https://x.dev' + p, {method, body: body && JSON.stringify(body), headers: {...(key ? {Authorization: 'Bearer ' + key} : {}), ...(origin ? {Origin: origin} : {})}}), env);
  return {call, env, kv};
}

test('the private service needs a key and only the Mac can write the ledger', async () => {
  const {call, env} = await worker();
  assert.equal((await call('/api/finanzas')).status, 401);
  assert.equal((await call('/api/finanzas', {key: 'wrong'})).status, 401);
  assert.equal((await call('/api/finanzas', {key: env.APP_KEY, method: 'PUT', body: {rows: []}})).status, 403);
  assert.equal((await call('/api/finanzas', {key: env.MAC_KEY, method: 'PUT', body: {rows: [{id: 'a'}]}})).status, 200);
  const r = await call('/api/finanzas', {key: env.APP_KEY});
  assert.deepEqual((await r.json()).rows, [{id: 'a'}]);
});

test('corrections from the phone wait for the Mac and are cleared once absorbed', async () => {
  const {call, env} = await worker();
  assert.equal((await call('/api/finanzas/correcciones', {key: env.APP_KEY, method: 'POST', body: {row: {id: 't1', key: 'shop', amount: -5, eur: -5}, cat: 'personal.compras'}})).status, 200);
  assert.equal((await call('/api/finanzas/correcciones', {key: env.APP_KEY})).status, 403);
  const list = await (await call('/api/finanzas/correcciones', {key: env.MAC_KEY})).json();
  assert.equal(list.length, 1);
  await call('/api/finanzas/correcciones?hasta=' + list[0].at, {key: env.MAC_KEY, method: 'DELETE'});
  assert.equal((await (await call('/api/finanzas/correcciones', {key: env.MAC_KEY})).json()).length, 0);
});

test('CORS only opens to the Sebas OS page', async () => {
  const {call, env} = await worker();
  const ok = await call('/api/finanzas', {key: env.APP_KEY, origin: 'https://sebastiansalas01.github.io'});
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://sebastiansalas01.github.io');
  const bad = await call('/api/finanzas', {key: env.APP_KEY, origin: 'https://evil.example'});
  assert.equal(bad.headers.get('Access-Control-Allow-Origin'), null);
});

// ---- Pantalla ----
function bootUi(seed) {
  const storage = new Map(Object.entries(seed));
  const elements = new Map();
  const element = id => { if (!elements.has(id)) elements.set(id, {innerHTML: '', textContent: '', value: '', append() {}, setAttribute() {}}); return elements.get(id); };
  class FixedDate extends Date { constructor(...a) { super(...(a.length ? a : ['2026-12-14T12:00:00+02:00'])); } static now() { return new Date('2026-12-14T12:00:00+02:00').getTime(); } }
  const ctx = vm.createContext({URL, URLSearchParams, AbortSignal, Intl, Date: FixedDate, Math, JSON, Number, String, Map, Set, Error, Promise, structuredClone, console, fetch: async () => { throw Error('Failed to fetch'); }, setTimeout(fn) { fn(); }, clearTimeout() {}, setInterval() {}, clearInterval() {}, alert() {}, navigator: {}, localStorage: {getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k)}, document: {visibilityState: 'visible', getElementById: element, querySelector: () => element('header'), querySelectorAll: () => [], addEventListener() {}, createElement: () => element('new')}, window: {}});
  for (const f of ['core.js', 'planner-core.js', 'life-core.js', 'ops-core.js', 'ops-ui.js', 'life-ui.js', 'recap-core.js', 'recap-ui.js', 'planner-ui.js', 'closing-core.js', 'closing-ui.js', 'results-core.js', 'results-ui.js', 'app.js', 'finanzas-core.js', 'finanzas-ui.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx);
  return {element, run: s => vm.runInContext(s, ctx), storage};
}

test('without a key the screen asks to link the device', () => {
  const app = bootUi({});
  app.run("view('finanzas')");
  assert.match(app.element('app').innerHTML, /Activa tus finanzas/);
});

test('with data the screen shows the month, categories and escaped merchants', () => {
  const rows = F.ledger([card('Facebk *Q DUBLIN', 40), card('<img src=x onerror=alert(1)> LVOV', 12), tx({amount: 3000, out: false, code: 'TRANSFER', party: 'ACME WORKS SL'})], {learned: {'acme works sl': {cat: 'ingresos.trabajo', dir: 'in'}}});
  const app = bootUi({sebasFinanzasKeyV1: JSON.stringify('k'.repeat(40)), sebasFinanzasCacheV1: JSON.stringify({generated: '2026-12-14T10:00:00Z', _fetched: new Date().toISOString(), rows})});
  app.run("view('finanzas')");
  const html = app.element('app').innerHTML;
  assert.match(html, /diciembre 2026/);
  assert.match(html, /Anuncios/);
  assert.match(html, /Trabajo/);
  assert.doesNotMatch(html, /<img src=x/);
  app.run("SebasFinanzasUI.scope('klimb')");
  assert.doesNotMatch(app.element('app').innerHTML, /Trabajo/);
});
