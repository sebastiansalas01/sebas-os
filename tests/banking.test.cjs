const {test} = require('node:test'), assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

async function mods() {
  return {
    ...await import('../server/banking/enablebanking.mjs'),
    ...await import('../server/banking/store.mjs'),
    ...await import('../server/banking/service.mjs'),
    ...await import('../server/banking/verify.mjs'),
    ...await import('../server/banking/mock.mjs'),
  };
}

async function setup(port = 0) {
  const m = await mods();
  const keys = m.mockKeys();
  const eb = m.createMockEnableBanking({publicKey: keys.publicKey, bankUrl: 'http://localhost:' + port + '/mock-bank'});
  const client = new m.EnableBankingClient({appId: 'mock-app', privateKey: keys.privateKey, fetcher: eb.fetcher});
  const store = new m.MemoryStore();
  const service = new m.BankingService({client, store, redirectUrl: 'http://localhost:' + port + '/callback'});
  return {m, keys, eb, client, store, service};
}

test('JWT lleva kid, iss, aud y firma RS256 verificable; rechaza más de 24 h', async () => {
  const {m, keys} = await setup();
  const token = m.signJwt({appId: 'app-1', privateKey: keys.privateKey, now: Date.parse('2026-11-27T10:00:00Z')});
  const [h, p] = token.split('.').slice(0, 2).map(x => JSON.parse(Buffer.from(x, 'base64url')));
  assert.deepEqual(h, {typ: 'JWT', alg: 'RS256', kid: 'app-1'});
  assert.equal(p.iss, 'enablebanking.com');
  assert.equal(p.aud, 'api.enablebanking.com');
  assert.equal(p.exp - p.iat, 3600);
  assert.throws(() => m.signJwt({appId: 'a', privateKey: keys.privateKey, ttl: 86401}), /24 horas/);
});

test('el cliente no permite pagos ni rutas fuera de solo lectura', async () => {
  const {m, client} = await setup();
  assert.equal(m.isReadOnlyRoute('POST', '/payments'), false);
  assert.equal(m.isReadOnlyRoute('POST', '/payments/x/submit'), false);
  assert.equal(m.isReadOnlyRoute('GET', '/accounts/abc/transactions'), true);
  await assert.rejects(client.request('POST', '/payments', {body: {}}), /solo lectura/);
});

test('autorización completa con datos de prueba: estado, sesión, cuentas EUR/USD/GBP y paginación', async () => {
  const {service, store, eb} = await setup();
  const url = await service.start({country: 'GB'});
  const auth = eb.auths.get(new URL(url).searchParams.get('authorization_id'));
  assert.equal(auth.psu_type, 'personal');
  assert.equal(auth.access.transactions, true);
  assert.ok(Date.parse(auth.access.valid_until) > Date.now());
  // El banco simulado devuelve code + state al callback.
  const code = 'code-test';
  eb.codes.set(code, auth);
  const r = await service.callback(new URLSearchParams({code, state: auth.state}));
  assert.deepEqual(r, {accounts: 3, currencies: ['EUR', 'GBP', 'USD']});
  const report = await service.sync({days: 30});
  assert.equal(report.rows.EUR.transactions, 3); // dos páginas
  assert.equal(report.rows.GBP.transactions, 2); // primera página vacía, sigue
  assert.equal(report.rows.EUR.pending, 1);
  assert.deepEqual(report.refundsFoundIn, ['EUR', 'USD', 'GBP']);
  assert.equal(report.movementsOk, true);
  assert.equal(report.readyForAutoSync, false);
  // Sin duplicados al repetir.
  await service.sync({days: 30});
  assert.equal(Object.values(store.state.transactions).flat().length, 7);
  assert.ok(!eb.calls.some(c => c.includes('payments')));
});

test('callback rechaza estado desconocido, reutilizado o con error del banco', async () => {
  const {service, eb} = await setup();
  await assert.rejects(service.callback(new URLSearchParams({code: 'x', state: 'falso'})), /caducó|no la inició/);
  const url = await service.start({country: 'GB'});
  const auth = eb.auths.get(new URL(url).searchParams.get('authorization_id'));
  await assert.rejects(service.callback(new URLSearchParams({error: 'access_denied', state: auth.state})), /no se completó/);
  // El estado ya se consumió: no se puede reutilizar.
  eb.codes.set('c2', auth);
  await assert.rejects(service.callback(new URLSearchParams({code: 'c2', state: auth.state})), /caducó|no la inició/);
});

test('detección de reembolsos solo en abonos con texto de devolución', async () => {
  const {m} = await setup();
  assert.equal(m.isRefund({credit_debit_indicator: 'CRDT', remittance_information: ['Refund shop']}), true);
  assert.equal(m.isRefund({credit_debit_indicator: 'CRDT', remittance_information: ['Salary']}), false);
  assert.equal(m.isRefund({credit_debit_indicator: 'DBIT', remittance_information: ['Refund shop']}), false);
});

test('los datos bancarios no pueden ir dentro del repositorio y se guardan con 0600/0700', async () => {
  const {m} = await setup();
  const repo = path.resolve(__dirname, '..');
  assert.throws(() => m.assertOutside(path.join(repo, 'state.json'), repo), /repositorio/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bank-'));
  const file = path.join(dir, 'sub', 'state.json');
  const store = new m.BankStore(file);
  await store.save({pending: {}, sessions: [], accounts: {}, transactions: {}});
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
  fs.writeFileSync(path.join(dir, 'k.pem'), 'x', {mode: 0o644});
  await assert.rejects(m.loadPrivateKey(path.join(dir, 'k.pem')), /permisos/);
  fs.rmSync(dir, {recursive: true});
});

test('servidor HTTP: solo localhost, flujo completo por redirecciones y sin datos sensibles en /status', async () => {
  const {m} = await setup();
  const server0 = http.createServer();
  await new Promise(r => server0.listen(0, '127.0.0.1', r));
  const port = server0.address().port;
  await new Promise(r => server0.close(r));
  const {service, eb} = await setup(port);
  const server = m.createBankingServer({service, port, country: 'GB', mockBank: eb.bank});
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  try {
    const get = (p, host = 'localhost:' + port) => new Promise((ok, ko) => http.get({host: '127.0.0.1', port, path: p, headers: {Host: host}}, res => { let b = ''; res.on('data', d => b += d); res.on('end', () => ok({status: res.statusCode, location: res.headers.location, body: b})); }).on('error', ko));
    assert.equal((await get('/', 'evil.example')).status, 403);
    let r = await get('/start?country=GB');
    assert.equal(r.status, 302);
    r = await get(new URL(r.location).pathname + new URL(r.location).search);
    assert.equal(r.status, 302);
    const cb = new URL(r.location);
    assert.equal(cb.pathname, '/callback');
    r = await get(cb.pathname + cb.search);
    assert.equal(r.status, 200);
    assert.match(r.body, /Cuentas: 3/);
    const status = JSON.parse((await get('/status')).body);
    assert.deepEqual(status, {sessions: 1, accounts: 3, byCurrency: {EUR: 1, USD: 1, GBP: 1}, lastSync: null, autoSync: false});
    assert.equal((await get('/callback?code=x&state=' + encodeURIComponent('<script>'))).body.includes('<script>'), false);
  } finally { await new Promise(r => server.close(r)); }
});

test('página de retorno: solo pasa code/state/error válidos a localhost fijo, limpia la URL y su CSP cubre el script', () => {
  const vm = require('node:vm'), crypto = require('node:crypto');
  const html = fs.readFileSync(path.join(__dirname, '..', 'banking-callback.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash = crypto.createHash('sha256').update(script).digest('base64');
  assert.ok(html.includes("script-src 'sha256-" + hash + "'"));
  assert.ok(html.includes('content="no-referrer"'));
  const run = search => {
    const out = {replaced: null, cleaned: null, text: ''};
    vm.runInNewContext(script, {
      URLSearchParams,
      location: {search, pathname: '/sebas-os/banking-callback.html', replace: u => { out.replaced = u; }},
      history: {replaceState: (a, b, u) => { out.cleaned = u; }},
      document: {getElementById: () => ({set textContent(v) { out.text = v; }})},
    });
    return out;
  };
  let r = run('?code=abc-123&state=st_1&extra=x');
  assert.equal(r.replaced, 'http://localhost:8790/callback?code=abc-123&state=st_1');
  assert.equal(r.cleaned, '/sebas-os/banking-callback.html');
  r = run('?error=access_denied&state=st_1');
  assert.equal(r.replaced, 'http://localhost:8790/callback?state=st_1&error=access_denied');
  for (const bad of ['?code=a', '?state=s', '?code=a%22><script>&state=s', '?code=a&state=s%2F..%2Fx', '?code=a&state=s&error=Bad Value'])
    assert.equal(run(bad).replaced, null, bad);
  assert.equal(run('?code=a').cleaned, '/sebas-os/banking-callback.html');
});
