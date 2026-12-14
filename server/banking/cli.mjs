#!/usr/bin/env node
// Uso (desde la raíz del repo):
//   node server/banking/cli.mjs check              comprueba clave, permisos y la app en Enable Banking
//   node server/banking/cli.mjs aspsps GB          busca Wise entre los bancos de un país
//   node server/banking/cli.mjs serve [--mock]     levanta el servicio local en 127.0.0.1
//   node server/banking/cli.mjs sync [--days 90]   descarga movimientos a mano
//   node server/banking/cli.mjs verify             resumen EUR/USD/GBP sin importes
//   node server/banking/cli.mjs revoke             cierra las sesiones en Enable Banking
// Configuración fuera del repo: ~/.config/sebas-os/enablebanking/config.json
//   {"appId": "...", "redirectUrl": "http://localhost:8790/callback", "country": "GB"}
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {EnableBankingClient, loadPrivateKey} from './enablebanking.mjs';
import {BankStore, MemoryStore, DEFAULT_STATE, assertOutside} from './store.mjs';
import {BankingService, createBankingServer} from './service.mjs';
import {verificationReport, formatReport} from './verify.mjs';
import {createMockEnableBanking, mockKeys} from './mock.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CONFIG_DIR = resolve(homedir(), '.config/sebas-os/enablebanking');

async function config() {
  let file = {};
  try { file = JSON.parse(await readFile(resolve(CONFIG_DIR, 'config.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const env = process.env;
  const port = Number(env.ENABLEBANKING_PORT || file.port || 8790);
  return {
    appId: env.ENABLEBANKING_APP_ID || file.appId || '',
    keyPath: env.ENABLEBANKING_KEY_PATH || file.keyPath || resolve(CONFIG_DIR, 'private.pem'),
    redirectUrl: env.ENABLEBANKING_REDIRECT_URL || file.redirectUrl || 'https://sebastiansalas01.github.io/sebas-os/banking-callback.html',
    tlsKey: file.tlsKey || resolve(CONFIG_DIR, 'localhost-key.pem'),
    tlsCert: file.tlsCert || resolve(CONFIG_DIR, 'localhost-cert.pem'),
    country: (env.ENABLEBANKING_COUNTRY || file.country || 'GB').toUpperCase(),
    statePath: env.ENABLEBANKING_STATE_PATH || file.statePath || DEFAULT_STATE,
    port,
  };
}

async function build({mock = false} = {}) {
  const c = await config();
  if (mock) {
    const keys = mockKeys();
    const eb = createMockEnableBanking({publicKey: keys.publicKey, bankUrl: 'http://localhost:' + c.port + '/mock-bank'});
    const client = new EnableBankingClient({appId: 'mock-app', privateKey: keys.privateKey, fetcher: eb.fetcher});
    return {c, client, store: new MemoryStore(), mockBank: eb.bank};
  }
  assertOutside(c.keyPath, REPO);
  assertOutside(c.statePath, REPO);
  if (!c.appId) throw Error('Falta appId en ' + resolve(CONFIG_DIR, 'config.json') + ' (se obtiene al registrar la app en Enable Banking).');
  const client = new EnableBankingClient({appId: c.appId, privateKey: await loadPrivateKey(c.keyPath)});
  return {c, client, store: new BankStore(c.statePath)};
}

const [cmd, ...args] = process.argv.slice(2);
const flag = name => args.includes(name);
const value = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };

try {
  if (cmd === 'check') {
    const {client} = await build({mock: flag('--mock')});
    const app = await client.application();
    console.log('Aplicación:', app.name, '· entorno:', app.environment, '· activa:', app.active);
  } else if (cmd === 'aspsps') {
    const {client} = await build({mock: flag('--mock')});
    const list = await client.aspsps((args.find(a => !a.startsWith('--')) || 'GB').toUpperCase());
    const wise = list.filter(a => /wise/i.test(a.name));
    console.log(wise.length ? wise.map(a => a.name + ' (' + a.country + ') · consentimiento máx. ' + Math.round((a.maximum_consent_validity || 0) / 86400) + ' días').join('\n') : 'Wise no aparece en ese país. Bancos listados: ' + list.length);
  } else if (cmd === 'serve') {
    const {c, client, store, mockBank} = await build({mock: flag('--mock')});
    const service = new BankingService({client, store, redirectUrl: c.redirectUrl});
    // Si el retorno es https y apunta al puerto de este servicio (localhost o un subdominio propio
    // que resuelve a 127.0.0.1, con certificado de Let's Encrypt), el servicio escucha por https.
    const back = new URL(c.redirectUrl);
    const secure = !mockBank && back.protocol === 'https:' && Number(back.port || 443) === c.port;
    const tls = secure ? {key: await loadPrivateKey(c.tlsKey), cert: await readFile(c.tlsCert, 'utf8')} : null;
    const extraHosts = secure && !['localhost', '127.0.0.1'].includes(back.hostname) ? [back.host] : [];
    const server = createBankingServer({service, port: c.port, country: c.country, mockBank, tls, extraHosts});
    const base = (secure ? 'https://' : 'http://') + (extraHosts[0] || 'localhost:' + c.port);
    server.listen(c.port, '127.0.0.1', () => console.log('Servicio bancario local en ' + base + (mockBank ? ' (datos de prueba)' : '')));
  } else if (cmd === 'sync') {
    const {client, store, c} = await build({mock: flag('--mock')});
    const report = await new BankingService({client, store, redirectUrl: c.redirectUrl}).sync({days: Number(value('--days', 90))});
    console.log(formatReport(report));
  } else if (cmd === 'verify') {
    const {store} = await build();
    console.log(formatReport(verificationReport(await store.load())));
  } else if (cmd === 'revoke') {
    const {client, store, c} = await build();
    await new BankingService({client, store, redirectUrl: c.redirectUrl}).revoke();
    console.log('Sesiones cerradas.');
  } else {
    console.log('Comandos: check, aspsps <PAÍS>, serve [--mock], sync [--days N], verify, revoke');
  }
} catch (e) {
  console.error('Error:', e.message);
  process.exitCode = 1;
}
