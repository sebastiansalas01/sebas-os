// SEBAS OS · enfoque: Hábitos, Comida y Finanzas.
// Capa final: reutiliza los datos ya guardados (hábitos, cronómetros, menú, finanzas) y
// sustituye las pantallas principales por unas más limpias. Inglés queda fuera; Mila Perla pasa a KLIMB.
(function () {
  'use strict';
  if (typeof view !== 'function') return;
  const g = globalThis;
  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const KEY = 'sebasFocusV1';
  const st = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = s => localStorage.setItem(KEY, JSON.stringify(s));
  const today = () => kyivDay();
  const shift = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const DIAS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
  const wd = day => new Date(day + 'T12:00:00Z').getUTCDay();
  const min = () => SebasPlanner.minute();
  const eur = n => (n < 0 ? '−' : '') + Math.abs(n || 0).toLocaleString('es-ES', {minimumFractionDigits: 0, maximumFractionDigits: 0}) + ' €';

  // ── Fuera inglés, Mila Perla → KLIMB ──────────────────────────────────
  const BLOCKS = ['milaperla-1', 'milaperla-2', 'milaperla-3'];
  for (const t of TRACKS) if (t.id.startsWith('milaperla-')) t.name = 'KLIMB · bloque ' + t.id.slice(-1);
  const baseHabits = HabitFocus.habits.bind(HabitFocus);
  HabitFocus.habits = day => baseHabits(day).filter(x => x.id !== 'ingles').map(x => x.id === 'klimb' ? {...x, name: 'KLIMB'} : x);
  const baseItems = HabitSwipe.items.bind(HabitSwipe);
  // KLIMB ya no va por bloques: las horas llegan solas desde el Mac.
  const isBlock = x => String(x?.id || '').startsWith('milaperla-') || /(KLIMB|Mila Perla) · bloque/i.test(x?.name || '');
  HabitSwipe.items = () => baseItems().filter(x => x.id !== 'ingles' && !isBlock(x));
  if (g.HabitHistory?.items) {
    const baseHist = HabitHistory.items.bind(HabitHistory);
    HabitHistory.items = day => { const l = baseHist(day).filter(x => !isBlock(x)); return l.some(x => x.id === 'klimb') ? l : [{id: 'klimb', name: 'KLIMB'}, ...l]; };
  }
  const strip = (x, d = 0) => {
    if (d > 4 || !x || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.filter(e => !(e && typeof e === 'object' && (e.id === 'ingles' || isBlock(e) || /preply|ingl[eé]s/i.test(e.name || '')))).map(e => strip(e, d + 1));
    if (Object.getPrototypeOf(x) !== Object.prototype) return x;
    for (const k of Object.keys(x)) x[k] = strip(x[k], d + 1);
    return x;
  };
  for (const fn of ['routine', 'agenda', 'command']) {
    const base = SebasPlanner[fn];
    if (typeof base === 'function') SebasPlanner[fn] = function (...a) { return strip(base.apply(this, a)); };
  }

  // ── Hábitos ───────────────────────────────────────────────────────────
  const HABITS = [
    {id: 'oracion', name: 'Oración', icon: '🙏', color: '#7561d8', tip: 'Después de cepillarte, siéntate a orar.'},
    {id: 'gym', name: 'Gimnasio', icon: '💪', color: '#249887', tip: 'Ponte la ropa. Cardio suave primero.'},
    {id: 'lectura', name: 'Lectura', icon: '📖', color: '#e6a23b', tip: 'Abre el libro y lee una página.'},
    {id: 'klimb', name: 'KLIMB', icon: '🚀', color: '#176c7a', tip: 'Horas de trabajo real: se suman solas mientras trabajas con Claude.', hours: true},
  ];
  // Horas activas de KLIMB que calcula el Mac a partir de tus sesiones de Claude.
  const ACT = 'sebasActividadV1';
  const act = () => { try { return JSON.parse(localStorage.getItem(ACT)) || null; } catch { return null; } };
  const actDay = day => (act()?.dias || []).find(d => d.dia === day) || null;
  let actLoading = false;
  async function loadAct(force) {
    const key = JSON.parse(localStorage.getItem('sebasFinanzasKeyV1') || 'null');
    const a = act();
    if (!key || actLoading || (!force && a && Date.now() - Date.parse(a._fetched || 0) < 5 * 60e3)) return;
    actLoading = true;
    try {
      const url = JSON.parse(localStorage.getItem('sebasFinanzasUrlV1') || 'null') || 'https://sebas-os-finanzas.inessevilla.workers.dev';
      const r = await fetch(url + '/api/actividad', {headers: {Authorization: 'Bearer ' + key}, cache: 'no-store'});
      if (r.ok) { const d = await r.json(); d._fetched = new Date().toISOString(); localStorage.setItem(ACT, JSON.stringify(d)); if (['hoy', 'habitos'].includes(activeTab)) view(activeTab, true); }
    } catch { /* sin red: se queda lo último */ }
    actLoading = false;
  }
  const klimbManual = day => ['klimb', ...BLOCKS].reduce((n, id) => n + secs(id, day), 0) / 60;
  const klimbMin = day => Math.max(actDay(day)?.minutos || 0, klimbManual(day));
  const goal = id => id === 'klimb' ? (act()?.objetivoMin || 300) : (TRACKS.find(t => t.id === id)?.goal || 30);
  const hrs = m => (m / 60).toLocaleString('es-ES', {minimumFractionDigits: 1, maximumFractionDigits: 1}) + ' h';
  const rec = (day) => HabitFocus.records()[day] || {};
  const secs = (id, day) => day === today() ? currentSeconds(id) : (trackData(id, day).seconds || 0);
  const isDone = (id, day) => rec(day)[id] === true || trackData(id, day).done;
  const skipped = (id, day) => !!st().skip?.[day]?.[id] || !!(g.DailyActions && DailyActions.skipped(id, day));
  function progress(h, day) {
    if (h.hours) return rec(day).klimb === true ? 1 : Math.min(1, klimbMin(day) / goal('klimb'));
    return isDone(h.id, day) ? 1 : Math.min(.99, secs(h.id, day) / (goal(h.id) * 60));
  }
  const done = (h, day) => progress(h, day) >= 1;
  function streak(h) {
    let d = today(), n = 0;
    if (!done(h, d)) d = shift(d, -1);
    while (n < 400 && done(h, d)) { n++; d = shift(d, -1); }
    return n;
  }

  // ── Comida ────────────────────────────────────────────────────────────
  const MEALS = [['breakfast', 'Desayuno', 490], ['snackam', 'Snack', 660], ['lunch', 'Almuerzo', 810], ['snackpm', 'Merienda', 1020], ['dinner', 'Cena', 1200]];
  const MAIN = ['breakfast', 'lunch', 'dinner'];
  const eaten = (type, day = today()) => MAIN.includes(type) ? rec(day)[type] === true : !!st().snacks?.[day]?.[type];
  const water = (day = today()) => st().water?.[day] || 0;
  const WATER_GOAL = 8;

  // Los hábitos saltados no cuentan: ni suman ni penalizan.
  function dayScore(day) {
    const hs = HABITS.filter(x => !skipped(x.id, day) || done(x, day));
    const h = hs.reduce((n, x) => n + progress(x, day), 0);
    const m = MAIN.filter(t => eaten(t, day)).length;
    return Math.round((h + m) / (hs.length + MAIN.length) * 100);
  }

  // Las funciones antiguas vuelven a "hoy" al guardar: nos quedamos en la pantalla actual.
  let stay = '';
  function keep(fn) { stay = activeTab; try { fn(); } finally { stay = ''; } view(activeTab, true); }

  // ── Piezas visuales ───────────────────────────────────────────────────
  function ring(pct, size = 120, stroke = 11, label = '') {
    const r = (size - stroke) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, pct / 100)));
    return `<svg class="fo-ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-label="${pct} %">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".14" stroke-width="${stroke}"/>
      <circle class="fo-ring-v" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" style="--c:${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
      ${label ? `<text x="50%" y="50%" text-anchor="middle" dominant-baseline="central">${label}</text>` : ''}</svg>`;
  }
  const bar = (p, color) => `<div class="fo-bar"><i style="width:${Math.round(p * 100)}%;background:${color}"></i></div>`;
  const timeTxt = m => SebasPlanner.time(m);
  function liveTimer(id) {
    const running = activeTrack?.id === id;
    return `<span class="fo-time ${running ? 'on' : ''}" data-track-seconds="${id}">${formatTime(secs(id, today()))}</span>`;
  }
  function habitButtons(id, isDoneNow) {
    if (isDoneNow) return `<button class="fo-btn ghost" onclick="SebasFocus.undo('${id}')">Deshacer</button>`;
    const running = activeTrack?.id === id;
    return `<button class="fo-btn ${running ? 'warn' : ''}" onclick="SebasFocus.${running ? 'pause' : 'start'}('${id}')">${running ? '❚❚ Pausar' : '▶ Empezar'}</button>
      <button class="fo-btn primary" onclick="SebasFocus.complete('${id}')">✓ Hecho</button>`;
  }
  function week(h) {
    const d0 = today();
    return `<div class="fo-week">${[-6, -5, -4, -3, -2, -1, 0].map(n => { const d = shift(d0, n), p = progress(h, d); return `<span class="${p >= 1 ? 'ok' : p > 0 ? 'part' : ''} ${n === 0 ? 'now' : ''}" style="--c:${h.color}" title="${d}">${DIAS[wd(d)]}</span>`; }).join('')}</div>`;
  }
  const nextHabit = () => HABITS.find(h => !done(h, today()) && !skipped(h.id, today()));
  // Tarjeta de KLIMB: horas de hoy, tramos y semana.
  function klimbBody(h, d, compact) {
    const m = klimbMin(d), a = actDay(d), g0 = goal('klimb'), auto = a && a.minutos >= klimbManual(d);
    const wk = [-6, -5, -4, -3, -2, -1, 0].map(n => { const x = shift(d, n); return {x, m: klimbMin(x)}; });
    const top = Math.max(g0, ...wk.map(w => w.m));
    const upd = act()?.generado ? new Intl.DateTimeFormat('es-ES', {timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit'}).format(new Date(act().generado)) : '';
    return `<div class="fo-now-meta"><span class="fo-time">${hrs(m)}</span><span class="muted">de ${hrs(g0)} · ${auto ? 'con Claude' : 'cronómetro'}</span></div>
      ${bar(Math.min(1, m / g0), h.color)}
      <p class="muted fo-small">${a ? `${a.tramos.length} tramos activos${a.tramos.length ? ' · ' + a.tramos.slice(-3).map(t => t.desde + '–' + t.hasta).join(', ') : ''}` : 'Aún sin actividad hoy'}${upd ? ' · actualizado ' + upd : ''}</p>
      ${compact ? '' : `<div class="fo-hbars">${wk.map(w => `<div class="${w.x === d ? 'now' : ''}"><i style="height:${Math.max(3, w.m / top * 100).toFixed(0)}%"></i><small>${DIAS[wd(w.x)]}</small><b>${w.m ? Math.round(w.m / 60) : ''}</b></div>`).join('')}</div>
      <p class="muted fo-small">Esta semana: <b>${hrs(wk.reduce((n, w) => n + w.m, 0))}</b>. Solo cuenta cuando escribes a Claude; si pasan más de 25 min sin escribir, deja de contar.</p>`}`;
  }

  // ── HOY ───────────────────────────────────────────────────────────────
  function finance() {
    let c; try { c = JSON.parse(localStorage.getItem('sebasFinanzasCacheV1')); } catch { c = null; }
    if (!c?.rows?.length || !g.SebasFinanzas) return null;
    const rows = c.rows.filter(r => r.group !== 'interno' && r.eur != null), m = today().slice(0, 7);
    const s = SebasFinanzas.summary(c.rows, m);
    const spentToday = -rows.filter(r => r.date === today() && r.eur < 0).reduce((n, r) => n + r.eur, 0);
    const bal = (c.accounts || []).filter(a => a.eur != null).reduce((n, a) => n + a.eur, 0);
    const top = s.cats.filter(x => x.total < 0)[0];
    return {s, spentToday, bal, hasBal: (c.accounts || []).some(a => a.eur != null), top};
  }

  function hoy() {
    const d = today(), score = dayScore(d), m = min();
    const hDone = HABITS.filter(h => done(h, d)).length, mDone = MAIN.filter(t => eaten(t)).length;
    const hour = Math.floor(m / 60), hello = hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';
    const h = nextHabit();
    const meal = MEALS.find(([t, , at]) => !eaten(t) && at + 120 >= m) || MEALS.find(([t]) => !eaten(t));
    const food = meal && chosenFood(meal[0]);
    const f = finance();
    const ev = (g.googleEvents || []).filter(e => !e.allDay && e.start && e.start.slice(0, 10) === d && Date.parse(e.end || e.start) > Date.now()).slice(0, 3);
    let now = '';
    if (h) {
      const p = progress(h, d);
      now = `<section class="card fo-now" style="--c:${h.color}">
        <span class="eyebrow">AHORA TOCA</span>
        <div class="fo-now-row"><span class="fo-emoji">${h.icon}</span><div><h2>${esc(h.name)}</h2><p class="muted">${esc(h.tip)}</p></div></div>
        ${h.hours ? klimbBody(h, d, true) : `<div class="fo-now-meta">${liveTimer(h.id)}<span class="muted">de ${goal(h.id)} min</span></div>${bar(p, h.color)}`}
        <div class="fo-actions">${habitButtons(h.id, false)}<button class="fo-btn ghost" onclick="SebasFocus.skip('${h.id}')">Saltar hoy</button></div>
      </section>`;
    } else {
      now = `<section class="card fo-now fo-win"><span class="eyebrow">HÁBITOS DE HOY</span><h2>Todo hecho 🎉</h2><p class="muted">Has cumplido tus hábitos. Mañana, a por otra.</p></section>`;
    }
    return `<div class="fo">
      <section class="fo-hero">
        <div class="fo-hero-l"><span class="fo-hello">${hello}, Sebas</span><h2>${score >= 100 ? 'Día perfecto' : score >= 60 ? 'Vas muy bien' : score > 0 ? 'Sigue sumando' : 'Empieza fuerte'}</h2>
          <div class="fo-pills">
            <button onclick="view('habitos')"><b>${hDone}/${HABITS.length}</b>hábitos</button>
            <button onclick="view('comidas')"><b>${mDone}/3</b>comidas</button>
            <button onclick="view('comidas')"><b>${water()}/${WATER_GOAL}</b>vasos</button>
          </div></div>
        <div class="fo-hero-r">${ring(score, 112, 11, score + '%')}</div>
      </section>
      ${now}
      ${food ? `<section class="card fo-meal" onclick="openFood('${food.id}')">
        <img src="${mealImage(meal[0], food)}" alt="" loading="lazy">
        <div class="fo-meal-t"><span class="eyebrow">${meal[1].toUpperCase()} · ${timeTxt(meal[2])}</span><h3>${esc(food.name)}</h3><small>${food.minutes} min · toca para ver la receta</small></div>
        <button class="fo-check" onclick="event.stopPropagation();SebasFocus.eat('${meal[0]}')" aria-label="Marcar ${meal[1]} como hecho">✓</button>
      </section>` : `<section class="card fo-meal fo-win"><div class="fo-meal-t"><span class="eyebrow">COMIDA</span><h3>Comidas de hoy completas</h3></div></section>`}
      ${f ? `<section class="card fo-money" onclick="view('finanzas')">
        <div><span class="eyebrow">${f.hasBal ? 'SALDO EN WISE' : 'ESTE MES'}</span><b class="fo-big">${f.hasBal ? eur(f.bal) : eur(f.s.net)}</b></div>
        <div class="fo-money-g">
          <span><small>Hoy</small><b>${eur(-f.spentToday)}</b></span>
          <span><small>Gastos del mes</small><b>${eur(-f.s.spend)}</b></span>
          <span><small>Ingresos</small><b class="pos">${eur(f.s.income)}</b></span>
        </div>
        ${f.top ? `<p class="muted fo-small">Donde más gastas: ${f.top.icon} ${esc(f.top.name)} · ${eur(f.top.total)}</p>` : ''}
      </section>` : `<section class="card fo-money" onclick="view('finanzas')"><span class="eyebrow">FINANZAS</span><h3>Activa tus finanzas</h3><p class="muted">Un toque y verás tu saldo y tus movimientos aquí.</p></section>`}
      ${ev.length ? `<section class="card fo-agenda"><div class="fo-head"><span class="eyebrow">HOY EN TU CALENDARIO</span><button class="fo-link" onclick="view('calendario')">Ver agenda</button></div>
        ${ev.map(e => `<div class="fo-ev"><b>${new Intl.DateTimeFormat('es-ES', {timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit'}).format(new Date(e.start))}</b><span>${esc(e.name)}</span></div>`).join('')}</section>` : ''}
      <section class="card fo-days"><span class="eyebrow">TU SEMANA</span>
        <div class="fo-daygrid">${[-6, -5, -4, -3, -2, -1, 0].map(n => { const x = shift(d, n), s = dayScore(x); return `<div class="${n === 0 ? 'now' : ''}">${ring(s, 40, 5)}<small>${DIAS[wd(x)]}</small></div>`; }).join('')}</div>
      </section>
    </div>`;
  }

  // ── PROGRESO: personal + KLIMB, temperatura y consejos ────────────────
  const lastN = (n, from = today()) => Array.from({length: n}, (_, i) => shift(from, i - (n - 1)));
  const monthDays = () => { const out = []; for (let x = today().slice(0, 8) + '01'; x <= today(); x = shift(x, 1)) out.push(x); return out; };
  const sum = (arr, f = x => x) => arr.reduce((n, x) => n + (f(x) || 0), 0);
  // Minutos dedicados: lo que marcó el cronómetro; si lo marcaste hecho sin cronómetro, cuenta su objetivo.
  const habitMin = (id, day) => { const s = secs(id, day) / 60; return isDone(id, day) && s < 1 ? goal(id) : s; };
  const fmtM = m => { m = Math.round(m || 0); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''); };
  const toMin = t => { const [h, mm] = String(t || '0:0').split(':').map(Number); return h * 60 + (mm || 0); };
  const hhmm = m => { m = Math.round(m); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const dec = n => n.toFixed(1).replace('.', ',');

  // Horario real de un día: primer tramo (desde las 5:00) y último, contando lo que siguió pasada la medianoche.
  function horario(day) {
    const ts = actDay(day)?.tramos || [];
    const own = ts.filter(t => toMin(t.desde) >= 300);
    if (!own.length) return null;
    const end = t => toMin(t.hasta) || 1440;
    let fin = Math.max(...own.map(end));
    for (const t of (actDay(shift(day, 1))?.tramos || []).filter(t => toMin(t.desde) < 300)) fin = Math.max(fin, 1440 + toMin(t.hasta));
    return {ini: Math.min(...own.map(t => toMin(t.desde))), fin, largo: Math.max(0, ...ts.map(t => t.min || 0))};
  }
  const LATE = 23 * 60 + 30;

  // Temperatura de los últimos 7 días: cuánto trabajas frente a tu objetivo, noches tarde y hábitos.
  function temperatura() {
    const days = lastN(7), g0 = goal('klimb');
    const work = days.map(klimbMin), avg = sum(work) / 7;
    const hs = days.map(horario).filter(Boolean), late = hs.filter(h => h.fin > LATE).length;
    const personal = HABITS.filter(h => !h.hours);
    const pDone = sum(days, d => personal.filter(h => done(h, d)).length) / (7 * personal.length);
    let deg = avg < g0 * .6 ? 36.6 - (1 - avg / g0) * 1.6 : 36.6 + Math.max(0, avg / g0 - 1) * 1.6 + late * .25 + (pDone < .4 ? .3 : 0);
    deg = Math.max(35, Math.min(41, deg));
    const lvl = deg < 36 ? ['Frío', '#3a8fd6', 'Poco trabajo de KLIMB esta semana.']
      : deg < 37.3 ? ['En su punto', '#1d8a63', 'Buen ritmo, sin pasarte.']
      : deg < 38 ? ['Caliente', '#e6a23b', 'Vas fuerte. Vigila el descanso.']
      : deg < 39 ? ['Con fiebre', '#e07a3b', 'Trabajas mucho más de lo previsto.']
      : ['Al límite', '#d64545', 'Demasiadas horas y noches tarde. Baja el ritmo.'];
    return {deg, lvl, avg, late, pDone, work, hs, g0};
  }

  function bestHours() {
    const h = new Array(24).fill(0);
    for (const x of lastN(14)) for (const t of actDay(x)?.tramos || []) {
      const a = toMin(t.desde), b = toMin(t.hasta) || 1440;
      for (let m = a; m < b; m += 5) h[Math.floor(m / 60) % 24] += 5;
    }
    let best = 0, at = 0;
    for (let i = 6; i <= 20; i++) { const v = h[i] + h[i + 1] + h[i + 2]; if (v > best) { best = v; at = i; } }
    return best ? `${at}:00 a ${at + 3}:00` : '';
  }
  const daysSince = (h, max = 14) => { for (let n = 0; n <= max; n++) if (done(h, shift(today(), -n))) return n; return max + 1; };

  function consejos(T) {
    const out = [], hoyH = horario(today()), m = min();
    if (T.avg > T.g0 * 1.4) out.push(['🔥', `En 7 días llevas <b>${fmtM(sum(T.work))}</b> de KLIMB: <b>${fmtM(T.avg)} al día</b>, y tu objetivo es ${fmtM(T.g0)}. Ponte una hora de cierre y respétala.`]);
    if (T.late >= 2) out.push(['🌙', `${T.late} de los últimos 7 días terminaste después de las 23:30 (de media a las <b>${hhmm(sum(T.hs.filter(h => h.fin > LATE), h => h.fin) / T.late)}</b>). Corta a las 23:00 para dormir 8 horas.`]);
    if (hoyH && hoyH.largo >= 180) out.push(['⏸️', `Hoy has tenido un tramo de <b>${fmtM(hoyH.largo)}</b> casi sin parar. Cada 90 minutos, levántate 5 minutos y bebe agua.`]);
    if (hoyH && m > 22 * 60 && klimbMin(today()) > T.g0) out.push(['🛑', `Son más de las 22:00 y hoy ya llevas ${fmtM(klimbMin(today()))}. Lo que quede, mañana con la cabeza fresca.`]);
    const gym = HABITS.find(h => h.id === 'gym'), gGap = gym ? daysSince(gym) : 0;
    if (gGap >= 2) out.push(['💪', gGap > 14 ? 'No hay gimnasio en las dos últimas semanas. Empieza con 30 minutos hoy.' : `Llevas <b>${gGap} días</b> sin gimnasio. Hoy, aunque sean 30 minutos.`]);
    const lect = sum(lastN(7), x => habitMin('lectura', x));
    if (lect < 70) out.push(['📖', `Esta semana: <b>${fmtM(lect)}</b> de lectura. 10 minutos antes de dormir bastan.`]);
    if (T.avg > 0 && T.avg < T.g0 * .6) out.push(['🚀', `Vas por debajo en KLIMB: ${fmtM(T.avg)} al día de ${fmtM(T.g0)}. Reserva un bloque fijo cada mañana.`]);
    const best = bestHours();
    if (best && out.length < 4) out.push(['⏰', `Tu franja más productiva es de <b>${best}</b>. Pon ahí lo más difícil del día.`]);
    if (!out.length) out.push(['✅', 'Buen equilibrio esta semana: trabajo, hábitos y descanso en su sitio. Sigue así.']);
    return out.slice(0, 4);
  }

  function habitos() {
    const d = today(), T = temperatura(), wk = lastN(7), mo = monthDays();
    const personal = HABITS.filter(h => !h.hours), K = HABITS.find(h => h.hours);
    const tPct = Math.round((T.deg - 35) / 6 * 100);
    const temp = `<section class="card fo-temp" style="--t:${T.lvl[1]}">
        <div class="fo-thermo" aria-hidden="true"><span><i style="height:${tPct}%"></i></span><b></b></div>
        <div class="fo-temp-t"><span class="eyebrow">TU TEMPERATURA · 7 DÍAS</span>
          <div class="fo-temp-v"><b class="fo-deg">${dec(T.deg)}°</b><h3>${T.lvl[0]}</h3></div>
          <p class="muted fo-small">${T.lvl[2]}</p>
          <div class="fo-temp-g"><span><b>${hrs(T.avg)}</b>KLIMB al día</span><span><b>${T.late}</b>noches tarde</span><span><b>${Math.round(T.pDone * 100)}%</b>hábitos</span></div></div>
      </section>`;
    const tips = `<section class="card fo-tips"><span class="eyebrow">TE ACONSEJO</span>${consejos(T).map(([i, t]) => `<div class="fo-tip"><span>${i}</span><p>${t}</p></div>`).join('')}</section>`;

    const rows = personal.map(h => {
      const p = progress(h, d), ok = p >= 1, sk = skipped(h.id, d) && !ok, s = streak(h);
      const w = sum(wk, x => habitMin(h.id, x)), m = sum(mo, x => habitMin(h.id, x)), nd = wk.filter(x => done(h, x)).length;
      const run = activeTrack?.id === h.id;
      const btns = sk ? `<button class="fo-mini" onclick="SebasFocus.unskip('${h.id}')" aria-label="Recuperar ${esc(h.name)}">↺</button>`
        : ok ? `<button class="fo-mini on" onclick="SebasFocus.undo('${h.id}')" aria-label="Deshacer ${esc(h.name)}">✓</button>`
        : `<button class="fo-mini ${run ? 'warn' : ''}" onclick="SebasFocus.${run ? 'pause' : 'start'}('${h.id}')" aria-label="${run ? 'Pausar' : 'Empezar'} ${esc(h.name)}">${run ? '❚❚' : '▶'}</button><button class="fo-mini primary" onclick="SebasFocus.complete('${h.id}')" aria-label="Marcar ${esc(h.name)} como hecho">✓</button>`;
      return `<div class="fo-pg ${ok ? 'ok' : ''} ${sk ? 'skip' : ''}" style="--c:${h.color}">
        <div class="fo-pg-h"><span class="fo-emoji sm">${h.icon}</span>
          <div class="fo-pg-t"><b>${esc(h.name)}${s ? ` <em>🔥 ${s}</em>` : ''}</b><small>${ok ? 'Hecho hoy ✓' : sk ? 'Saltado hoy' : `${liveTimer(h.id)} de ${goal(h.id)} min`}</small></div>
          <div class="fo-pg-b">${btns}</div></div>
        ${bar(p, h.color)}
        <div class="fo-pg-n"><span><b>${fmtM(w)}</b>7 días</span><span><b>${fmtM(m)}</b>este mes</span><span><b>${nd}/7</b>días hecho</span></div>
        ${week(h)}
      </div>`;
    }).join('');
    const pToday = personal.filter(h => done(h, d)).length;
    const pWeek = sum(personal, h => sum(wk, x => habitMin(h.id, x)));

    const kw = wk.map(x => ({x, m: klimbMin(x)})), top = Math.max(goal('klimb'), ...kw.map(y => y.m));
    const proj = {};
    for (const x of wk) for (const [k, v] of Object.entries(actDay(x)?.proyectos || {})) proj[k] = (proj[k] || 0) + v;
    const pTot = Math.max(1, sum(Object.values(proj)));
    const past = lastN(7, shift(d, -1)).map(horario).filter(Boolean); // días ya terminados
    const ini = past.length ? sum(past, h => h.ini) / past.length : 0, fin = past.length ? sum(past, h => h.fin) / past.length : 0;
    const a = actDay(d), upd = act()?.generado ? new Intl.DateTimeFormat('es-ES', {timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit'}).format(new Date(act().generado)) : '';
    const klimb = `<section class="card fo-sec" style="--c:${K.color}">
        <div class="fo-head"><span class="eyebrow">🚀 KLIMB · NEGOCIO</span><span class="muted fo-small">${upd ? 'actualizado ' + upd : 'sin datos aún'}</span></div>
        <div class="fo-kpis"><span><b>${hrs(klimbMin(d))}</b>hoy</span><span><b>${hrs(sum(kw, y => y.m))}</b>7 días</span><span><b>${hrs(sum(mo, klimbMin))}</b>este mes</span></div>
        ${bar(Math.min(1, klimbMin(d) / goal('klimb')), K.color)}
        <p class="muted fo-small">Objetivo: ${hrs(goal('klimb'))} al día · se suma solo mientras trabajas con Claude</p>
        <div class="fo-hbars">${kw.map(w => `<div class="${w.x === d ? 'now' : ''}"><b>${w.m ? dec(w.m / 60) : ''}</b><i style="height:${Math.max(3, w.m / top * 100).toFixed(0)}%"></i><small>${DIAS[wd(w.x)]}</small></div>`).join('')}</div>
        ${past.length ? `<div class="fo-sched"><span>🕘</span><p>Últimos 7 días: empiezas de media a las <b>${hhmm(ini)}</b> y terminas a las <b>${hhmm(fin)}</b>.</p></div>` : ''}
        ${Object.keys(proj).length ? `<div class="fo-split">${Object.entries(proj).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<div><span>${esc(k)}</span><b>${hrs(v)}</b>${bar(v / pTot, K.color)}</div>`).join('')}</div>` : ''}
        <p class="muted fo-small">${a?.tramos?.length ? 'Hoy: ' + a.tramos.map(t => t.desde + '–' + t.hasta).join(' · ') : 'Hoy aún sin actividad.'}</p>
      </section>`;

    const heat = Array.from({length: 35}, (_, i) => shift(d, i - 34)).map(x => { const v = HABITS.reduce((n, h) => n + progress(h, x), 0) / HABITS.length; return `<i class="${x === d ? 'now' : ''}" style="opacity:${(.12 + v * .88).toFixed(2)}" title="${x} · ${Math.round(v * 100)} %"></i>`; }).join('');
    return `<div class="fo">
      ${temp}
      ${tips}
      <section class="card fo-sec"><div class="fo-head"><span class="eyebrow">🙂 PERSONAL · HÁBITOS</span><span class="muted fo-small">${pToday}/${personal.length} hoy · ${fmtM(pWeek)} en 7 días</span></div>${rows}</section>
      ${klimb}
      <section class="card fo-heat"><span class="eyebrow">ÚLTIMAS 5 SEMANAS</span><div class="fo-heatgrid">${heat}</div>
        <button class="fo-link" onclick="SebasFocus.fixDay()">Corregir un día anterior</button></section>
    </div>`;
  }

  // ── COMIDA ────────────────────────────────────────────────────────────
  const AISLES = [
    ['🥩', 'Proteínas', /huevo|pollo|salmon|carne|ternera|res\b|pavo|atun|jamon|cerdo|pescado|gamba|tofu|beef/],
    ['🥦', 'Fruta y verdura', /espinaca|champi|tomate|banan|platano|aguacate|verdura|arandano|patata|cebolla|ajo|lechuga|zanahoria|manzana|fresa|limon|pepino|pimiento|brocoli|fruta|calabac|frutos rojos/],
    ['🫙', 'Despensa', /cafe|mani|cacahuete|arroz|\bpan\b|granola|aceite|sriracha|salsa|avena|pasta|miel|especia|\bsal\b|tortilla|cereal|chocolate|nuez|almendra/],
    ['🥛', 'Lácteos', /yogur|leche|queso|mantequilla|kefir|nata/],
  ];
  const aisle = name => { const n = norm(name); return AISLES.find(a => a[2].test(n)) || AISLES[2]; };
  const waterDue = () => Math.max(0, Math.min(WATER_GOAL, Math.round((min() - 480) / (1320 - 480) * WATER_GOAL)));
  const mealsOn = day => MEALS.filter(([t]) => eaten(t, day)).length;

  function foodTips() {
    const out = [], d = today(), m = min(), past = lastN(7).slice(0, 6);
    const due = waterDue(), w = water();
    if (w + 1 < due) out.push(['💧', `A esta hora deberías ir por <b>${due} vasos</b> y llevas ${w}. Bebe uno ahora.`]);
    // Solo cuentan los días en que registraste algo: si no apuntaste nada, no te regaño.
    const logged = past.filter(x => mealsOn(x) > 0), noBreak = logged.filter(x => !eaten('breakfast', x)).length;
    if (logged.length >= 3 && noBreak >= 2) out.push(['🍳', `Te saltaste el desayuno <b>${noBreak} de ${logged.length} días</b> que registraste. Déjalo preparado la noche antes.`]);
    const wDays = past.filter(x => water(x) > 0), wAvg = sum(wDays, x => water(x)) / (wDays.length || 1);
    if (wDays.length >= 3 && wAvg < 6) out.push(['🚰', `Bebes de media <b>${dec(wAvg)} vasos</b> al día. Ten una botella en el escritorio mientras trabajas.`]);
    const y = shift(d, -1), late = horario(y);
    if (late && late.fin > LATE && mealsOn(y) > 0 && !eaten('dinner', y)) out.push(['🌙', 'Ayer trabajaste hasta tarde y no marcaste la cena. Cena antes de seguir trabajando.']);
    return out.slice(0, 3);
  }

  function comidas() {
    const d = today(), w = water(), s = st(), m = min();
    const weights = Object.entries(s.weight || {}).sort(([a], [b]) => a.localeCompare(b)).slice(-30);
    const lastW = weights.at(-1)?.[1], weekAgo = weights.filter(([k]) => k <= shift(d, -7)).at(-1)?.[1];
    const spark = weights.length > 1 ? (() => { const v = weights.map(x => x[1]), lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1; return `<svg class="fo-spark" viewBox="0 0 200 50" preserveAspectRatio="none"><polyline fill="none" stroke="#176c7a" stroke-width="2.5" stroke-linejoin="round" points="${v.map((y, i) => (i / (v.length - 1) * 200).toFixed(1) + ',' + (46 - (y - lo) / span * 42).toFixed(1)).join(' ')}"/></svg>`; })() : '';
    const n = mealsOn(d), due = waterDue();
    const score = Math.round((n / MEALS.length * .6 + Math.min(1, w / WATER_GOAL) * .4) * 100);
    const next = MEALS.find(([t, , at]) => !eaten(t) && at + 90 >= m) || MEALS.find(([t]) => !eaten(t));
    const nf = next && chosenFood(next[0]);
    let legacy = '';
    try { legacy = mealsDashboard().replace(/^\s*<section class="card">[\s\S]*?<\/section>/, '').replace(/<details class="card"><summary>Lista de compra<\/summary>[\s\S]*?<\/details>/, ''); } catch { legacy = ''; }
    const wk = lastN(7), wkMeals = sum(wk, mealsOn), wkWater = sum(wk, x => water(x));
    const tips = foodTips();
    return `<div class="fo">
      <section class="fo-hero fo-food-hero">
        <div class="fo-hero-l"><span class="fo-hello">Comida de hoy</span><h2>${n === MEALS.length && w >= WATER_GOAL ? 'Día completo 🎉' : nf ? `Ahora: ${next[1].toLowerCase()}` : 'Comidas hechas'}</h2>
          <div class="fo-pills"><button onclick="document.querySelector('.fo-menu')?.scrollIntoView({behavior:'smooth'})"><b>${n}/${MEALS.length}</b>comidas</button>
            <button onclick="SebasFocus.water(${w + 1})"><b>${w}/${WATER_GOAL}</b>+1 vaso</button>
            <button onclick="document.getElementById('fo-kg')?.focus()"><b>${lastW ? lastW.toLocaleString('es-ES') : '—'}</b>kg</button></div></div>
        <div class="fo-hero-r">${ring(score, 104, 10, score + '%')}</div>
      </section>
      ${nf ? `<section class="card fo-meal" onclick="openFood('${nf.id}')">
        <img src="${mealImage(next[0], nf)}" alt="" loading="lazy">
        <div class="fo-meal-t"><span class="eyebrow">TOCA · ${next[1].toUpperCase()} · ${timeTxt(next[2])}</span><h3>${esc(nf.name)}</h3><small>${nf.minutes} min · toca para ver la receta</small></div>
        <button class="fo-check" onclick="event.stopPropagation();SebasFocus.eat('${next[0]}')" aria-label="Marcar ${next[1]} como hecho">✓</button>
      </section>` : ''}
      ${tips.length ? `<section class="card fo-tips"><span class="eyebrow">TE ACONSEJO</span>${tips.map(([i, t]) => `<div class="fo-tip"><span>${i}</span><p>${t}</p></div>`).join('')}</section>` : ''}
      <section class="card fo-water"><div class="fo-head"><span class="eyebrow">AGUA</span><span class="muted fo-small">${w >= WATER_GOAL ? '¡Objetivo cumplido!' : w >= due ? `Vas al día · te faltan ${WATER_GOAL - w}` : `Vas ${due - w} por detrás`}</span></div>
        <div class="fo-glasses">${Array.from({length: WATER_GOAL}, (_, i) => `<button class="${i < w ? 'on' : ''} ${i === due - 1 && w < due ? 'due' : ''}" onclick="SebasFocus.water(${i < w ? i : i + 1})" aria-label="${i + 1} vasos">💧</button>`).join('')}</div></section>
      <section class="card fo-menu"><span class="eyebrow">TU MENÚ DE HOY</span>
        ${MEALS.map(([t, name, at]) => { const food = chosenFood(t), ok = eaten(t), now = next && next[0] === t, late = !ok && at + 90 < m; return food ? `<div class="fo-mealrow ${ok ? 'ok' : ''} ${now ? 'now' : ''}">
          <button class="fo-thumb" onclick="openFood('${food.id}')"><img src="${mealImage(t, food)}" alt="" loading="lazy"></button>
          <button class="fo-mealtxt" onclick="openFood('${food.id}')"><small>${name} · ${timeTxt(at)}${now ? ' · <em>ahora</em>' : late ? ' · <em class="late">¿la hiciste?</em>' : ''}</small><b>${esc(food.name)}</b><span>${food.minutes} min · receta</span></button>
          <button class="fo-check ${ok ? 'on' : ''}" onclick="SebasFocus.eat('${t}')" aria-label="${ok ? 'Desmarcar' : 'Marcar'} ${name}">✓</button></div>` : ''; }).join('')}
      </section>
      <section class="card fo-fweek"><div class="fo-head"><span class="eyebrow">TU SEMANA</span><span class="muted fo-small">${wkMeals}/${7 * MEALS.length} comidas · ${dec(wkWater / 7)} vasos/día</span></div>
        <div class="fo-fbars">${wk.map(x => { const mm = mealsOn(x), ww = water(x); return `<div class="${x === d ? 'now' : ''}"><span><i class="m" style="height:${mm / MEALS.length * 100}%"></i><i class="w" style="height:${Math.min(1, ww / WATER_GOAL) * 100}%"></i></span><small>${DIAS[wd(x)]}</small></div>`; }).join('')}</div>
        <p class="muted fo-small"><i class="fo-key m"></i>comidas <i class="fo-key w"></i>agua</p></section>
      <section class="card fo-weight"><div class="fo-head"><span class="eyebrow">PESO</span>${lastW && weekAgo ? `<span class="fo-small ${lastW - weekAgo > 0 ? 'up' : 'down'}">${lastW - weekAgo > 0 ? '▲' : '▼'} ${Math.abs(lastW - weekAgo).toFixed(1)} kg en 7 días</span>` : ''}</div>
        ${spark}
        <div class="fo-wform"><input id="fo-kg" type="number" inputmode="decimal" step="0.1" min="30" max="250" placeholder="${lastW || 'Tu peso de hoy'}" aria-label="Peso en kg"><span>kg</span><button class="fo-btn primary" onclick="SebasFocus.weigh()">Guardar</button></div>
      </section>
      ${shopping()}
      ${legacy}
    </div>`;
  }

  // ── Lista de compra con asistente: "ya tengo huevos, pan y espinacas" ──
  const norm = x => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
  const stem = w => w.replace(/(es|s)$/, '');
  const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'con', 'y', 'o', 'gotas', 'pocas', 'al', 'a', 'en', 'para', 'g', 'gr', 'ml', 'kg']);
  const words = x => norm(x).split(' ').filter(w => w && !STOP.has(w) && !/^\d+$/.test(w)).map(stem);
  function shopItems() {
    const seen = new Map();
    for (const m of dailyFood()) for (const i of m.ingredients || []) { const k = words(i).join(' '); if (k && !seen.has(k)) seen.set(k, {k, name: i}); }
    return [...seen.values()];
  }
  const haveSet = () => new Set(st().have?.[today()] || []);
  function shopping() {
    const items = shopItems(), have = haveSet(), missing = items.filter(x => !have.has(x.k));
    return `<section class="card fo-shop"><div class="fo-head"><span class="eyebrow">LISTA DE COMPRA</span><span class="muted fo-small">${missing.length ? `Te faltan ${missing.length} de ${items.length}` : 'Lo tienes todo ✓'}</span></div>
      <div class="fo-ask"><textarea id="fo-shop-q" name="lista-compra-nota" rows="1" placeholder="Dime qué tienes: «ya tengo huevos, pan y café»" autocomplete="off" autocapitalize="sentences" autocorrect="on" spellcheck="true" enterkeyhint="send" data-form-type="other" data-lpignore="true" data-1p-ignore onkeydown="if(event.key==='Enter'){event.preventDefault();SebasFocus.shopSay()}"></textarea>
        <button class="fo-btn" onclick="SebasFocus.listen()" aria-label="Dictar">🎤</button><button class="fo-btn primary" onclick="SebasFocus.shopSay()">OK</button></div>
      <p class="fo-reply" id="fo-shop-msg" ${shopMsg ? '' : 'hidden'}>${shopMsg}</p>
      ${AISLES.map(([ic, name]) => { const l = [...missing, ...items.filter(x => have.has(x.k))].filter(x => aisle(x.name)[1] === name); const left = l.filter(x => !have.has(x.k)).length; return l.length ? `<div class="fo-aisle"><small>${ic} ${name}<em>${left ? left + ' por comprar' : 'listo ✓'}</em></small><ul class="fo-shoplist">${l.map(x => `<li class="${have.has(x.k) ? 'ok' : ''}"><button onclick="SebasFocus.toggleHave('${esc(x.k)}')"><span>${have.has(x.k) ? '✓' : ''}</span>${esc(x.name)}</button></li>`).join('')}</ul></div>` : ''; }).join('')}
      ${have.size ? '<button class="fo-link" onclick="SebasFocus.resetShop()">Empezar la lista de nuevo</button>' : ''}</section>`;
  }
  let shopMsg = '';
  // Entiende "ya tengo…", "compré…", "me falta / no tengo…" y listas con comas o "y".
  function shopParse(text) {
    const items = shopItems(), have = haveSet(), got = [], lost = [];
    const rest = norm(text);
    const segs = [];
    const re = /\b(no tengo|me faltan?|faltan?|sin)\b/g; let m, last = 0, neg = false;
    while ((m = re.exec(rest))) { segs.push({t: rest.slice(last, m.index), neg}); neg = true; last = m.index + m[0].length; }
    segs.push({t: rest.slice(last), neg});
    for (const sg of segs) {
      for (const chunk of sg.t.split(/,|\by\b|\be\b|\btambien\b|\bya tengo\b|\btengo\b|\bcompre\b|\bhay\b/)) {
        const w = words(chunk); if (!w.length) continue;
        for (const it of items) {
          const iw = it.k.split(' ');
          if (w.some(x => x.length > 2 && iw.includes(x))) (sg.neg ? lost : got).push(it);
        }
      }
    }
    const s = st(), d = today(); s.have ||= {}; const set = new Set(s.have[d] || []);
    got.forEach(x => set.add(x.k)); lost.forEach(x => set.delete(x.k)); s.have[d] = [...set]; save(s);
    const left = items.filter(x => !set.has(x.k)).map(x => x.name);
    const uniq = l => [...new Set(l.map(x => x.name))];
    shopMsg = (got.length ? `✓ Marcado: ${esc(uniq(got).join(', '))}. ` : '') + (lost.length ? `↺ Lo vuelvo a poner: ${esc(uniq(lost).join(', '))}. ` : '')
      + (!got.length && !lost.length ? 'No he encontrado eso en la lista de hoy. ' : '') + (left.length ? `Te faltan ${left.length}: <b>${esc(left.slice(0, 5).join(', '))}${left.length > 5 ? '…' : ''}</b>` : '<b>Ya lo tienes todo.</b>');
  }

  // ── MÁS ───────────────────────────────────────────────────────────────
  function mas() {
    const connected = !!(g.googleToken || (g.googleEvents || []).length);
    const row = (icon, name, sub, action) => `<button class="fo-row" onclick="${action}"><span class="fo-emoji sm">${icon}</span><span><b>${name}</b><small>${sub}</small></span><i>›</i></button>`;
    return `<div class="fo"><section class="card fo-list">
      ${row('📅', 'Agenda', connected ? 'Google Calendar conectado' : 'Conecta Google Calendar', "view('calendario')")}
      ${row('🗂️', 'Historial', 'Corrige hábitos de días anteriores', 'SebasFocus.fixDay()')}
      ${row('⚙️', 'Ajustes', 'Objetivos y calendario', "view('ajustes')")}
    </section></div>`;
  }

  // ── Copia automática en tu servidor ───────────────────────────────────
  // Lo que la app guarda en el teléfono (hábitos, comida, agua, peso, ajustes) se sube solo a tu
  // servidor privado. Si un día se borra la app, al volver a activar Finanzas se recupera todo.
  const SKIP = new Set(['sebasFinanzasKeyV1', 'sebasFinanzasUrlV1', 'sebasFinanzasCacheV1', 'sebasActividadV1', 'sebasRecapCache', 'sebasCloudBkV1']);
  const cloud = () => {
    try {
      const key = JSON.parse(localStorage.getItem('sebasFinanzasKeyV1') || 'null');
      const url = JSON.parse(localStorage.getItem('sebasFinanzasUrlV1') || 'null') || 'https://sebas-os-finanzas.inessevilla.workers.dev';
      return key ? {key, url} : null;
    } catch { return null; }
  };
  const hasData = () => !!localStorage.getItem(KEY);
  const snapshot = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!SKIP.has(k)) o[k] = localStorage.getItem(k); } return o; };
  let checked = false, lastSent = '';
  async function cloudCheck() {
    const c = cloud(); if (!c || checked) return;
    try {
      const r = await fetch(c.url + '/api/respaldo', {headers: {Authorization: 'Bearer ' + c.key}, cache: 'no-store'});
      if (!r.ok) return;
      const b = await r.json(); checked = true;
      if (b && b.data && !hasData()) {
        for (const [k, v] of Object.entries(b.data)) if (typeof v === 'string' && !SKIP.has(k)) localStorage.setItem(k, v);
        location.reload();
      }
    } catch { /* sin red: se reintenta */ }
  }
  async function cloudBackup() {
    const c = cloud(); if (!c) return;
    if (!checked) return cloudCheck();
    if (!hasData()) return;
    const data = snapshot(), s = JSON.stringify(data);
    if (s === lastSent) return;
    try {
      const r = await fetch(c.url + '/api/respaldo', {method: 'PUT', headers: {Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json'}, body: JSON.stringify({at: new Date().toISOString(), data}), keepalive: s.length < 60000});
      if (r.ok) { lastSent = s; localStorage.setItem('sebasCloudBkV1', new Date().toISOString()); }
    } catch { /* sin red: se reintenta */ }
  }
  setTimeout(cloudCheck, 1500);
  setInterval(cloudBackup, 2 * 60e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') cloudBackup(); else cloudCheck(); });

  const SCREENS = {hoy: [hoy, 'Hoy'], habitos: [habitos, 'Progreso'], comidas: [comidas, 'Comida'], mas: [mas, 'Más']};

  // ── Navegación ────────────────────────────────────────────────────────
  const prevView = view;
  view = function (tab, force = false) {
    if (stay && tab === 'hoy') tab = stay;
    if (tab === 'gym') tab = 'habitos';
    if (tab === 'learning') tab = 'hoy';
    prevView(tab, force);
    document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === tab || (b.dataset.tab === 'mas' && !['hoy', 'habitos', 'comidas', 'finanzas'].includes(tab)) ? 'page' : 'false'));
    const sc = SCREENS[tab];
    if (!sc) return;
    const app = document.getElementById('app'), title = document.querySelector('header h1');
    if (title) title.textContent = sc[1];
    if (app) app.innerHTML = sc[0]();
    if (tab === 'hoy' || tab === 'habitos') loadAct(false);
  };

  // Horas de KLIMB al día sin tocar nada: al abrir la app y cada 5 min mientras está abierta.
  const autoAct = () => { if (document.visibilityState === 'visible' && ['hoy', 'habitos'].includes(activeTab)) loadAct(false); };
  setInterval(autoAct, 5 * 60e3);
  document.addEventListener('visibilitychange', autoAct);

  // ── Deslizar hacia abajo para actualizar ──────────────────────────────
  // En lo alto de la pantalla, tira hacia abajo y suelta: horas de KLIMB, finanzas (Wise) y versión de la app.
  const ptr = document.createElement('div'); ptr.className = 'fo-ptr'; ptr.innerHTML = '<span>↓</span><b>Desliza para actualizar</b>'; document.body.appendChild(ptr);
  let pY = null, pX = 0, pDy = 0, pBusy = false;
  const ptrSay = (t, cls = '') => { ptr.querySelector('b').textContent = t; ptr.querySelector('span').textContent = cls.includes('busy') ? '↻' : cls.includes('done') ? '' : '↓'; ptr.className = 'fo-ptr ' + cls; };
  const scrolledInside = el => { for (; el && el !== document.body; el = el.parentElement) if (el.scrollTop > 0) return true; return false; };
  document.addEventListener('touchstart', e => {
    if (pBusy || e.touches.length !== 1 || window.scrollY > 0 || scrolledInside(e.target) || e.target.closest?.('input,textarea,select,.fz-sheet,[role=dialog]')) { pY = null; return; }
    pY = e.touches[0].clientY; pX = e.touches[0].clientX; pDy = 0;
  }, {passive: true});
  document.addEventListener('touchmove', e => {
    if (pY == null) return;
    const dy = e.touches[0].clientY - pY, dx = Math.abs(e.touches[0].clientX - pX);
    if (dy <= 0 || dx > dy) { pDy = 0; ptr.style.transform = ''; ptr.className = 'fo-ptr'; return; }
    pDy = dy; const d = Math.min(dy * 0.5, 70);
    ptr.style.transform = `translate(-50%, ${d}px)`;
    ptrSay(dy > 90 ? 'Suelta para actualizar' : 'Desliza para actualizar', 'show' + (dy > 90 ? ' ready' : ''));
  }, {passive: true});
  document.addEventListener('touchend', () => {
    if (pY == null) return; pY = null;
    if (pDy > 90) pullRefresh(); else { ptr.style.transform = ''; ptr.className = 'fo-ptr'; }
  });
  async function pullRefresh() {
    pBusy = true; haptic(); ptr.style.transform = 'translate(-50%, 56px)'; ptrSay('Actualizando…', 'show busy');
    try { (await navigator.serviceWorker?.getRegistration())?.update(); } catch { /* nada */ }
    loadAct(true);
    const msg = g.SebasFinanzasUI?.pull ? await g.SebasFinanzasUI.pull(t => ptrSay(t, 'show busy')) : '';
    await loadAct(true);
    view(activeTab, true);
    ptrSay(msg || '✓ Actualizado', 'show done');
    setTimeout(() => { ptr.style.transform = ''; ptr.className = 'fo-ptr'; pBusy = false; }, 1800);
  }

  const haptic = () => { try { navigator.vibrate?.(12); } catch { /* sin vibración */ } };
  g.SebasFocus = {
    HABITS, dayScore, streak, progress,
    start(id) { haptic(); stay = activeTab; beginTrack(id); stay = ''; view(activeTab, true); },
    pause(id) { haptic(); if (activeTrack?.id === id) commitTrack(); view(activeTab, true); },
    complete(id) { haptic(); keep(() => HabitSwipe.complete(id)); },
    undo(id) { keep(() => HabitFocus.set(id, false)); },
    skip(id) { haptic(); if (activeTrack?.id === id) commitTrack(); const s = st(), d = today(); s.skip ||= {}; s.skip[d] ||= {}; s.skip[d][id] = true; save(s); view(activeTab, true); },
    unskip(id) { const s = st(), d = today(); if (s.skip?.[d]) delete s.skip[d][id]; save(s); try { const r = DailyActions.records(); if (r[d]) { delete r[d][id]; writeStore('sebasSkippedHabitsV1', r); } } catch { /* nada */ } view(activeTab, true); },
    refresh() { loadAct(true); },
    shopSay() { const q = document.getElementById('fo-shop-q')?.value || ''; if (!q.trim()) return; shopParse(q); view(activeTab, true); },
    toggleHave(k) { const s = st(), d = today(); s.have ||= {}; const set = new Set(s.have[d] || []); set.has(k) ? set.delete(k) : set.add(k); s.have[d] = [...set]; save(s); shopMsg = ''; view(activeTab, true); },
    resetShop() { const s = st(); if (s.have) delete s.have[today()]; save(s); shopMsg = ''; view(activeTab, true); },
    // En la app del iPhone (pantalla de inicio) Safari no deja usar el reconocimiento de voz de la web:
    // abrimos el teclado para que dictes con su micrófono. En el navegador, se intenta escuchar directamente.
    listen() {
      const box = document.getElementById('fo-shop-q'), msg = document.getElementById('fo-shop-msg');
      const say = t => { shopMsg = t; if (msg) { msg.innerHTML = t; msg.hidden = false; } };
      const keyboard = () => { box?.focus(); say('Toca el <b>🎤 del teclado</b> (abajo) y di lo que tienes: «ya tengo huevos y pan». Después pulsa OK.'); };
      const R = g.SpeechRecognition || g.webkitSpeechRecognition;
      if (!R || navigator.standalone || matchMedia('(display-mode: standalone)').matches) return keyboard();
      let got = false;
      try {
        const r = new R(); r.lang = 'es-ES'; r.interimResults = false; r.maxAlternatives = 1;
        r.onresult = e => { got = true; const t = e.results[0][0].transcript; shopParse(t); shopMsg = '«' + esc(t) + '» → ' + shopMsg; view(activeTab, true); };
        r.onerror = () => { if (!got) keyboard(); };
        r.onend = () => { if (!got && shopMsg.startsWith('🎤')) keyboard(); };
        say('🎤 Te escucho…');
        r.start();
      } catch { keyboard(); }
    },
    backupNow: cloudBackup, _snapshot: snapshot,
    _shopParse: shopParse, _shopItems: shopItems,
    eat(type) {
      haptic();
      if (MAIN.includes(type)) return keep(() => HabitFocus.set(type, !eaten(type)));
      const s = st(), d = today(); s.snacks ||= {}; s.snacks[d] ||= {}; s.snacks[d][type] = !s.snacks[d][type]; save(s); view(activeTab, true);
    },
    water(n) { haptic(); const s = st(); s.water ||= {}; s.water[today()] = Math.max(0, Math.min(WATER_GOAL, n)); save(s); view(activeTab, true); },
    weigh() {
      const v = Number(String(document.getElementById('fo-kg')?.value || '').replace(',', '.'));
      if (!(v >= 30 && v <= 250)) return;
      const s = st(); s.weight ||= {}; s.weight[today()] = Math.round(v * 10) / 10; save(s); view(activeTab, true);
    },
    fixDay() { if (g.HabitHistory?.open) HabitHistory.open(shift(today(), -1)); else view('estadisticas'); },
  };

  view(activeTab && SCREENS[activeTab] || activeTab === 'finanzas' ? activeTab : 'hoy', true);
})();
