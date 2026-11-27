// Enable Banking simulado, con datos de prueba inventados (nada real).
// Verifica la firma del JWT con la clave pública, como haría el servicio real.
import {createVerify, generateKeyPairSync, randomUUID} from 'node:crypto';

export function mockKeys() {
  return generateKeyPairSync('rsa', {modulusLength: 2048, publicKeyEncoding: {type: 'spki', format: 'pem'}, privateKeyEncoding: {type: 'pkcs8', format: 'pem'}});
}

const tx = (ref, day, dir, amount, currency, text, status = 'BOOK') => ({entry_reference: ref, booking_date: day, value_date: day, credit_debit_indicator: dir, status, transaction_amount: {amount, currency}, remittance_information: [text]});

export const MOCK_ACCOUNTS = [
  {uid: 'acc-eur', currency: 'EUR', cash_account_type: 'CACC', identification_hash: 'h-eur'},
  {uid: 'acc-usd', currency: 'USD', cash_account_type: 'CACC', identification_hash: 'h-usd'},
  {uid: 'acc-gbp', currency: 'GBP', cash_account_type: 'CACC', identification_hash: 'h-gbp'},
];

export const MOCK_TRANSACTIONS = {
  'acc-eur': [
    [tx('e1', '2026-11-20', 'DBIT', '42.10', 'EUR', 'Card payment TEST SUPERMARKET'), tx('e2', '2026-11-21', 'CRDT', '42.10', 'EUR', 'Refund TEST SUPERMARKET')],
    [tx('e3', '2026-11-22', 'DBIT', '9.99', 'EUR', 'Card payment TEST STREAMING', 'PDNG')],
  ],
  'acc-usd': [[tx('u1', '2026-11-18', 'DBIT', '15.00', 'USD', 'Card payment TEST APP STORE'), tx('u2', '2026-11-19', 'CRDT', '15.00', 'USD', 'Reembolso TEST APP STORE')]],
  'acc-gbp': [[], [tx('g1', '2026-11-17', 'DBIT', '30.00', 'GBP', 'Card payment TEST TRAIN'), tx('g2', '2026-11-25', 'CRDT', '30.00', 'GBP', 'Chargeback TEST TRAIN')]],
};

export function createMockEnableBanking({publicKey, appId = 'mock-app', bankUrl = 'http://localhost:8790/mock-bank'}) {
  const auths = new Map();
  const codes = new Map();
  const calls = [];
  const json = (status, body) => ({ok: status < 400, status, json: async () => body});
  const verifyJwt = header => {
    const token = (header || '').replace(/^Bearer /, '');
    const [h, p, s] = token.split('.');
    if (!s) return false;
    const head = JSON.parse(Buffer.from(h, 'base64url'));
    const body = JSON.parse(Buffer.from(p, 'base64url'));
    const now = Math.floor(Date.now() / 1000);
    return head.alg === 'RS256' && head.kid === appId && body.iss === 'enablebanking.com' && body.aud === 'api.enablebanking.com' && body.exp > now && body.exp - body.iat <= 86400
      && createVerify('RSA-SHA256').update(h + '.' + p).verify(publicKey, Buffer.from(s, 'base64url'));
  };
  const fetcher = async (href, init = {}) => {
    const url = new URL(href);
    const method = init.method || 'GET';
    calls.push(method + ' ' + url.pathname);
    if (!verifyJwt(init.headers?.Authorization)) return json(401, {code: 401, message: 'Invalid JWT'});
    const body = init.body ? JSON.parse(init.body) : null;
    if (method === 'GET' && url.pathname === '/application') return json(200, {name: 'Mock', environment: 'SANDBOX', active: true, kid: appId});
    if (method === 'GET' && url.pathname === '/aspsps') return json(200, {aspsps: [{name: 'Wise', country: url.searchParams.get('country'), maximum_consent_validity: 15552000, psu_types: ['personal']}, {name: 'Mock ASPSP', country: url.searchParams.get('country')}]});
    if (method === 'POST' && url.pathname === '/auth') {
      if (!body?.access?.valid_until || !body.redirect_url || !body.state || body.aspsp?.name !== 'Wise') return json(422, {code: 'VALIDATION_ERROR', message: 'bad auth body'});
      if (body.access.transactions !== true || body.access.balances !== true) return json(422, {code: 'VALIDATION_ERROR', message: 'access'});
      const id = randomUUID();
      auths.set(id, body);
      return json(200, {url: bankUrl + '?authorization_id=' + id, authorization_id: id});
    }
    if (method === 'POST' && url.pathname === '/sessions') {
      const auth = codes.get(body?.code);
      if (!auth) return json(422, {code: 'WRONG_AUTH_CODE', message: 'Wrong code'});
      codes.delete(body.code);
      return json(200, {session_id: randomUUID(), accounts: MOCK_ACCOUNTS, aspsp: auth.aspsp, psu_type: 'personal', access: auth.access});
    }
    if (method === 'DELETE' && url.pathname.startsWith('/sessions/')) return json(200, {message: 'OK'});
    const m = url.pathname.match(/^\/accounts\/([\w-]+)\/transactions$/);
    if (method === 'GET' && m) {
      const pages = MOCK_TRANSACTIONS[m[1]];
      if (!pages) return json(404, {code: 'ACCOUNT_DOES_NOT_EXIST', message: 'no account'});
      const index = Number(url.searchParams.get('continuation_key') || 0);
      return json(200, {transactions: pages[index] || [], continuation_key: index + 1 < pages.length ? String(index + 1) : null});
    }
    return json(404, {code: 'NOT_FOUND', message: 'Not found'});
  };
  // Página del "banco" simulado: aprueba al instante y vuelve al callback.
  const bank = (url, res, headers) => {
    const auth = auths.get(url.searchParams.get('authorization_id'));
    if (!auth) { res.writeHead(400, headers); return res.end('Autorización desconocida'); }
    const code = randomUUID();
    codes.set(code, auth);
    const back = new URL(auth.redirect_url);
    back.searchParams.set('code', code);
    back.searchParams.set('state', auth.state);
    res.writeHead(302, {...headers, Location: back.toString()});
    return res.end();
  };
  return {fetcher, bank, calls, auths, codes};
}
