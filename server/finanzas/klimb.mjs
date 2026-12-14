// SEBAS OS → app de KLIMB: solo los movimientos de la categoría KLIMB (nunca los personales).
// Escribe KLIMB-Ecom/marca/ines-sevilla/servicio/banco-wise.json. La sincronización de la app de KLIMB
// (scripts/app_sincro.py) lo ve cambiar, lo mete en el resumen (empresa.banco) y lo sube.
import {readFile, writeFile, rename, mkdir} from 'node:fs/promises';
import {homedir} from 'node:os';
import {resolve, dirname} from 'node:path';
import {F} from './build.mjs';

export const KLIMB_FILE = process.env.KLIMB_BANCO_FILE || resolve(homedir(), 'KLIMB-Ecom/marca/ines-sevilla/servicio/banco-wise.json');

export function klimbPayload(rows, now = new Date()) {
  const movimientos = F.klimbMovements(rows).map(({id, ...m}) => ({...m, id}));
  const porMes = {};
  for (const m of movimientos) {
    const mes = m.fecha.slice(0, 7), x = porMes[mes] ||= {mes, entra: 0, sale: 0, cats: {}};
    if (m.tipo === 'in') x.entra += m.eur; else { x.sale += m.eur; x.cats[m.cat] = (x.cats[m.cat] || 0) + m.eur; }
  }
  const r2 = n => Math.round(n * 100) / 100;
  return {
    actualizado: now.toISOString(),
    fuente: 'Wise (solo lectura) categorizado en SEBAS OS',
    movimientos,
    meses: Object.values(porMes).sort((a, b) => b.mes.localeCompare(a.mes)).map(x => ({mes: x.mes, entra: r2(x.entra), sale: r2(x.sale), cats: Object.fromEntries(Object.entries(x.cats).map(([k, v]) => [k, r2(v)]))})),
  };
}

export async function exportKlimb(rows, {file = KLIMB_FILE} = {}) {
  try { await readFile(resolve(dirname(file), '..', 'tracker/finanzas.json')); } catch { return {written: 0, file: null}; }
  const data = klimbPayload(rows);
  let old = null;
  try { old = JSON.parse(await readFile(file, 'utf8')); } catch { /* primera vez */ }
  // Solo se reescribe si cambió algo, para no despertar la sincronización de KLIMB sin motivo.
  if (old && JSON.stringify(old.movimientos) === JSON.stringify(data.movimientos)) return {written: data.movimientos.length, file, unchanged: true};
  await mkdir(dirname(file), {recursive: true});
  await writeFile(file + '.tmp', JSON.stringify(data, null, 1) + '\n');
  await rename(file + '.tmp', file);
  return {written: data.movimientos.length, file};
}
