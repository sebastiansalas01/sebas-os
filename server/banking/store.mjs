// Almacén local de la integración bancaria. Vive fuera del repositorio,
// con directorio 0700 y archivo 0600. Escritura atómica.
import {mkdir, readFile, writeFile, rename, chmod} from 'node:fs/promises';
import {dirname, resolve, relative, isAbsolute} from 'node:path';
import {homedir} from 'node:os';

export const DEFAULT_STATE = resolve(homedir(), '.local/share/sebas-os/banking/state.json');

export function assertOutside(path, root) {
  const rel = relative(resolve(root), resolve(path));
  if (!rel.startsWith('..') && !isAbsolute(rel)) throw Error('Los datos bancarios no pueden guardarse dentro del repositorio.');
}

export const emptyState = () => ({pending: {}, sessions: [], accounts: {}, transactions: {}});

export class BankStore {
  constructor(file = DEFAULT_STATE) { this.file = file; }
  async load() {
    try { return JSON.parse(await readFile(this.file, 'utf8')); }
    catch (e) { if (e.code === 'ENOENT') return emptyState(); throw e; }
  }
  async save(state) {
    await mkdir(dirname(this.file), {recursive: true, mode: 0o700});
    await chmod(dirname(this.file), 0o700);
    const tmp = this.file + '.tmp';
    await writeFile(tmp, JSON.stringify(state), {mode: 0o600});
    await rename(tmp, this.file);
    await chmod(this.file, 0o600);
  }
}

export class MemoryStore {
  constructor(state) { this.state = state || emptyState(); }
  async load() { return structuredClone(this.state); }
  async save(s) { this.state = structuredClone(s); }
}
