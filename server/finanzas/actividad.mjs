// SEBAS OS · horas de trabajo activo en KLIMB, a partir de las sesiones de Claude en este Mac.
// Solo cuentan los mensajes escritos por ti (origin.kind = "human"). Lo que Claude hace solo
// (notificaciones, tareas programadas, otras sesiones, trabajo de noche) no suma horas.
// Regla: cada mensaje tuyo abre o alarga un tramo activo. Si pasan más de PAUSA minutos sin
// que escribas, el tramo se cierra COLA minutos después de tu último mensaje.
import {createReadStream} from 'node:fs';
import {readdir, stat} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';
import {readJson, writeJson} from './build.mjs';

const HOME = homedir();
const CONFIG = resolve(HOME, '.config/sebas-os/finanzas/actividad.json');
const CACHE = resolve(HOME, '.local/share/sebas-os/finanzas/actividad-cache.json');
const DEFAULTS = {
  // Carpetas de ~/.claude/projects que cuentan como trabajo de KLIMB.
  proyectos: {'-Users-sebastiansalas-KLIMB-Ecom': 'KLIMB', '-Users-sebastiansalas-Sistema-AdCode': 'Anuncios y producto'},
  pausa: 25, cola: 10, antes: 2, dias: 35, objetivoMin: 300,
};

const kyivDay = ms => new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Kyiv'}).format(new Date(ms));
const kyivTime = ms => new Intl.DateTimeFormat('es-ES', {timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit'}).format(new Date(ms));

// Marcas de tiempo de tus mensajes en un archivo de sesión (con caché por tamaño y fecha).
async function humanStamps(file, cache) {
  const s = await stat(file);
  const sig = s.size + ':' + Math.round(s.mtimeMs);
  if (cache[file]?.sig === sig) return cache[file].t;
  const t = [];
  const rl = createInterface({input: createReadStream(file, {encoding: 'utf8'}), crlfDelay: Infinity});
  for await (const line of rl) {
    if (!line.includes('"human"') || !line.includes('"type":"user"')) continue;
    let e; try { e = JSON.parse(line); } catch { continue; }
    if (e.type !== 'user' || e.isSidechain || e.isMeta || e.origin?.kind !== 'human') continue;
    const ms = Date.parse(e.timestamp);
    if (Number.isFinite(ms)) t.push(ms);
  }
  cache[file] = {sig, t};
  return t;
}

// Tramos activos a partir de marcas ordenadas.
export function spans(stamps, {pausa = 25, cola = 10, antes = 2} = {}) {
  const out = [];
  for (const ms of [...stamps].sort((a, b) => a - b)) {
    const last = out.at(-1);
    if (last && ms - last.lastMsg <= pausa * 60e3) { last.lastMsg = ms; last.end = ms + cola * 60e3; last.n++; }
    else out.push({start: ms - antes * 60e3, end: ms + cola * 60e3, lastMsg: ms, n: 1});
  }
  // Une tramos que se solapan (varias sesiones a la vez no cuentan doble).
  const merged = [];
  for (const x of out.sort((a, b) => a.start - b.start)) {
    const l = merged.at(-1);
    if (l && x.start <= l.end) { l.end = Math.max(l.end, x.end); l.n += x.n; } else merged.push({...x});
  }
  return merged;
}

// Reparte cada tramo por día (hora de Kyiv) y por proyecto.
export function byDay(tracks, {objetivoMin = 300} = {}) {
  const days = {};
  const add = (day, proj, min, start, end, n) => {
    const d = days[day] ||= {dia: day, minutos: 0, mensajes: 0, proyectos: {}, tramos: []};
    d.proyectos[proj] = (d.proyectos[proj] || 0) + min;
    d.tramos.push({desde: kyivTime(start), hasta: kyivTime(end), min: Math.round(min), proyecto: proj});
    d.mensajes += n;
  };
  for (const [proj, list] of Object.entries(tracks)) for (const s of list) {
    let a = s.start;
    while (a < s.end) {
      const day = kyivDay(a);
      let b = a; while (b < s.end && kyivDay(b) === day) b = Math.min(s.end, b + 15 * 60e3);
      add(day, proj, (b - a) / 60e3, a, b, a === s.start ? s.n : 0);
      a = b;
    }
  }
  // Total del día sin contar doble cuando dos proyectos se solapan.
  for (const d of Object.values(days)) {
    d.tramos.sort((x, y) => x.desde.localeCompare(y.desde));
    for (const k of Object.keys(d.proyectos)) d.proyectos[k] = Math.round(d.proyectos[k]);
  }
  return {days, objetivoMin};
}

export async function actividad({projectsDir = resolve(HOME, '.claude/projects'), now = Date.now()} = {}) {
  const cfg = {...DEFAULTS, ...(await readJson(CONFIG, {}))};
  const cache = await readJson(CACHE, {});
  const since = now - cfg.dias * 864e5;
  const stamps = {};
  for (const [dir, proj] of Object.entries(cfg.proyectos)) {
    let files = [];
    try { files = (await readdir(join(projectsDir, dir))).filter(f => f.endsWith('.jsonl')).map(f => join(projectsDir, dir, f)); } catch { continue; }
    for (const f of files) {
      if ((await stat(f)).mtimeMs < since) continue;
      for (const t of await humanStamps(f, cache)) if (t >= since) (stamps[proj] ||= []).push(t);
    }
  }
  for (const k of Object.keys(cache)) if (!(await stat(k).catch(() => null))) delete cache[k];
  await writeJson(CACHE, cache);
  // Total real: unión de todos los proyectos.
  const all = spans(Object.values(stamps).flat(), cfg);
  const perProject = Object.fromEntries(Object.entries(stamps).map(([p, t]) => [p, spans(t, cfg)]));
  const {days} = byDay(perProject, cfg);
  const totals = byDay({Total: all}, cfg).days;
  const dias = Object.keys(totals).sort().reverse().map(day => ({
    dia: day, minutos: Math.round(totals[day].proyectos.Total), mensajes: totals[day].mensajes,
    tramos: totals[day].tramos.map(({desde, hasta, min}) => ({desde, hasta, min})),
    proyectos: days[day]?.proyectos || {},
  }));
  return {version: 1, generado: new Date(now).toISOString(), objetivoMin: cfg.objetivoMin, regla: `Cuenta solo cuando escribes; pausa > ${cfg.pausa} min cierra el tramo`, dias};
}
