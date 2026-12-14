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
  HabitSwipe.items = () => baseItems().filter(x => x.id !== 'ingles').map(x => x.id.startsWith('milaperla-') ? {...x, name: 'KLIMB · bloque ' + x.id.slice(-1), caption: 'KLIMB'} : x);
  const strip = (x, d = 0) => {
    if (d > 4 || !x || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.filter(e => !(e && typeof e === 'object' && (e.id === 'ingles' || /preply|ingl[eé]s/i.test(e.name || '')))).map(e => strip(e, d + 1));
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
    {id: 'klimb', name: 'KLIMB', icon: '🚀', color: '#176c7a', tip: 'Tres bloques de 90 min: crea, prueba, vende.', blocks: BLOCKS},
  ];
  const goal = id => id === 'klimb' ? 270 : (TRACKS.find(t => t.id === id)?.goal || 30);
  const rec = (day) => HabitFocus.records()[day] || {};
  const secs = (id, day) => day === today() ? currentSeconds(id) : (trackData(id, day).seconds || 0);
  const isDone = (id, day) => rec(day)[id] === true || trackData(id, day).done;
  const skipped = (id, day) => !!(g.DailyActions && DailyActions.skipped(id, day));
  function progress(h, day) {
    if (h.blocks) {
      if (rec(day).klimb === true) return 1;
      return h.blocks.reduce((n, b) => n + (isDone(b, day) ? 1 : Math.min(.99, secs(b, day) / (goal(b) * 60))), 0) / h.blocks.length;
    }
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

  function dayScore(day) {
    const h = HABITS.reduce((n, x) => n + progress(x, day), 0);
    const m = MAIN.filter(t => eaten(t, day)).length;
    return Math.round((h + m) / (HABITS.length + MAIN.length) * 100);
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
  const nextBlock = h => h.blocks.find(b => !isDone(b, today())) || h.blocks[0];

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
      const id = h.blocks ? nextBlock(h) : h.id;
      const p = progress(h, d);
      now = `<section class="card fo-now" style="--c:${h.color}">
        <span class="eyebrow">AHORA TOCA</span>
        <div class="fo-now-row"><span class="fo-emoji">${h.icon}</span><div><h2>${h.blocks ? 'KLIMB · bloque ' + id.slice(-1) : esc(h.name)}</h2><p class="muted">${esc(h.tip)}</p></div></div>
        <div class="fo-now-meta">${liveTimer(id)}<span class="muted">de ${goal(id)} min</span></div>
        ${bar(h.blocks ? progress({blocks: [id]}, d) : p, h.color)}
        <div class="fo-actions">${habitButtons(id, false)}<button class="fo-btn ghost" onclick="SebasFocus.skip('${id}')">Saltar</button></div>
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

  // ── HÁBITOS ───────────────────────────────────────────────────────────
  function habitos() {
    const d = today();
    const weekPct = Math.round([-6, -5, -4, -3, -2, -1, 0].reduce((n, k) => n + HABITS.reduce((a, h) => a + progress(h, shift(d, k)), 0), 0) / (7 * HABITS.length) * 100);
    const best = Math.max(0, ...HABITS.map(streak));
    const cards = HABITS.map(h => {
      const p = progress(h, d), ok = p >= 1, s = streak(h), sk = skipped(h.blocks ? '' : h.id, d);
      const body = h.blocks
        ? `<div class="fo-blocks">${h.blocks.map(b => { const bd = isDone(b, d); return `<div class="fo-block ${bd ? 'ok' : ''} ${activeTrack?.id === b ? 'run' : ''}">
            <div class="fo-block-h"><b>Bloque ${b.slice(-1)}</b>${liveTimer(b)}</div>
            ${bar(bd ? 1 : Math.min(.99, secs(b, d) / (goal(b) * 60)), h.color)}
            <div class="fo-actions sm">${habitButtons(b, bd)}</div></div>`; }).join('')}</div>`
        : `<div class="fo-now-meta">${liveTimer(h.id)}<span class="muted">de ${goal(h.id)} min</span></div>${bar(p, h.color)}
           <div class="fo-actions">${habitButtons(h.id, ok)}${!ok && !sk ? `<button class="fo-btn ghost" onclick="SebasFocus.skip('${h.id}')">Saltar</button>` : ''}</div>`;
      return `<section class="card fo-habit ${ok ? 'ok' : ''}" style="--c:${h.color}">
        <div class="fo-habit-h"><span class="fo-emoji">${h.icon}</span><div class="fo-habit-t"><h2>${esc(h.name)}</h2><small>${ok ? 'Hecho hoy ✓' : sk ? 'Saltado hoy' : esc(h.tip)}</small></div>
          <span class="fo-streak ${s ? 'on' : ''}" title="Racha">🔥 ${s}</span></div>
        ${body}${week(h)}</section>`;
    }).join('');
    const heat = Array.from({length: 35}, (_, i) => shift(d, i - 34)).map(x => { const v = HABITS.reduce((n, h) => n + progress(h, x), 0) / HABITS.length; return `<i class="${x === d ? 'now' : ''}" style="opacity:${(.12 + v * .88).toFixed(2)}" title="${x} · ${Math.round(v * 100)} %"></i>`; }).join('');
    return `<div class="fo">
      <section class="fo-stats">
        <div><b>${weekPct}%</b><small>esta semana</small></div>
        <div><b>🔥 ${best}</b><small>mejor racha</small></div>
        <div><b>${HABITS.filter(h => done(h, d)).length}/${HABITS.length}</b><small>hoy</small></div>
      </section>
      ${cards}
      <section class="card fo-heat"><span class="eyebrow">ÚLTIMAS 5 SEMANAS</span><div class="fo-heatgrid">${heat}</div>
        <button class="fo-link" onclick="SebasFocus.fixDay()">Corregir un día anterior</button></section>
    </div>`;
  }

  // ── COMIDA ────────────────────────────────────────────────────────────
  function comidas() {
    const d = today(), w = water(), s = st();
    const weights = Object.entries(s.weight || {}).sort(([a], [b]) => a.localeCompare(b)).slice(-30);
    const lastW = weights.at(-1)?.[1], weekAgo = weights.filter(([k]) => k <= shift(d, -7)).at(-1)?.[1];
    const spark = weights.length > 1 ? (() => { const v = weights.map(x => x[1]), lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1; return `<svg class="fo-spark" viewBox="0 0 200 50" preserveAspectRatio="none"><polyline fill="none" stroke="#176c7a" stroke-width="2.5" stroke-linejoin="round" points="${v.map((y, i) => (i / (v.length - 1) * 200).toFixed(1) + ',' + (46 - (y - lo) / span * 42).toFixed(1)).join(' ')}"/></svg>`; })() : '';
    const n = MEALS.filter(([t]) => eaten(t)).length;
    let legacy = '';
    try { legacy = mealsDashboard().replace(/^\s*<section class="card">[\s\S]*?<\/section>/, ''); } catch { legacy = ''; }
    return `<div class="fo">
      <section class="fo-stats">
        <div><b>${n}/${MEALS.length}</b><small>comidas</small></div>
        <div><b>${w}/${WATER_GOAL}</b><small>vasos de agua</small></div>
        <div><b>${lastW ? lastW.toLocaleString('es-ES') + ' kg' : '—'}</b><small>peso</small></div>
      </section>
      <section class="card fo-water"><div class="fo-head"><span class="eyebrow">AGUA</span><span class="muted fo-small">${w >= WATER_GOAL ? '¡Objetivo cumplido!' : `Te faltan ${WATER_GOAL - w}`}</span></div>
        <div class="fo-glasses">${Array.from({length: WATER_GOAL}, (_, i) => `<button class="${i < w ? 'on' : ''}" onclick="SebasFocus.water(${i < w ? i : i + 1})" aria-label="${i + 1} vasos">💧</button>`).join('')}</div></section>
      <section class="card fo-menu"><span class="eyebrow">TU MENÚ DE HOY</span>
        ${MEALS.map(([t, name, at]) => { const food = chosenFood(t), ok = eaten(t); return food ? `<div class="fo-mealrow ${ok ? 'ok' : ''}">
          <button class="fo-thumb" onclick="openFood('${food.id}')"><img src="${mealImage(t, food)}" alt="" loading="lazy"></button>
          <button class="fo-mealtxt" onclick="openFood('${food.id}')"><small>${name} · ${timeTxt(at)}</small><b>${esc(food.name)}</b><span>${food.minutes} min · receta</span></button>
          <button class="fo-check ${ok ? 'on' : ''}" onclick="SebasFocus.eat('${t}')" aria-label="${ok ? 'Desmarcar' : 'Marcar'} ${name}">✓</button></div>` : ''; }).join('')}
      </section>
      <section class="card fo-weight"><div class="fo-head"><span class="eyebrow">PESO</span>${lastW && weekAgo ? `<span class="fo-small ${lastW - weekAgo > 0 ? 'up' : 'down'}">${lastW - weekAgo > 0 ? '▲' : '▼'} ${Math.abs(lastW - weekAgo).toFixed(1)} kg en 7 días</span>` : ''}</div>
        ${spark}
        <div class="fo-wform"><input id="fo-kg" type="number" inputmode="decimal" step="0.1" min="30" max="250" placeholder="${lastW || 'Tu peso de hoy'}" aria-label="Peso en kg"><span>kg</span><button class="fo-btn primary" onclick="SebasFocus.weigh()">Guardar</button></div>
      </section>
      ${legacy}
    </div>`;
  }

  // ── MÁS ───────────────────────────────────────────────────────────────
  function mas() {
    const connected = !!(g.googleToken || (g.googleEvents || []).length);
    const row = (icon, name, sub, action) => `<button class="fo-row" onclick="${action}"><span class="fo-emoji sm">${icon}</span><span><b>${name}</b><small>${sub}</small></span><i>›</i></button>`;
    return `<div class="fo"><section class="card fo-list">
      ${row('📅', 'Agenda', connected ? 'Google Calendar conectado' : 'Conecta Google Calendar', "view('calendario')")}
      ${row('🚀', 'KLIMB', 'Bloques de trabajo y proyecto', "view('proyectos')")}
      ${row('🗂️', 'Historial', 'Corrige hábitos de días anteriores', 'SebasFocus.fixDay()')}
      ${row('⚙️', 'Ajustes', 'Objetivos y calendario', "view('ajustes')")}
    </section></div>`;
  }

  const SCREENS = {hoy: [hoy, 'Hoy'], habitos: [habitos, 'Hábitos'], comidas: [comidas, 'Comida'], mas: [mas, 'Más']};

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
  };

  const haptic = () => { try { navigator.vibrate?.(12); } catch { /* sin vibración */ } };
  g.SebasFocus = {
    HABITS, dayScore, streak, progress,
    start(id) { haptic(); stay = activeTab; beginTrack(id); stay = ''; view(activeTab, true); },
    pause(id) { haptic(); if (activeTrack?.id === id) commitTrack(); view(activeTab, true); },
    complete(id) { haptic(); keep(() => HabitSwipe.complete(id)); },
    undo(id) { keep(() => HabitFocus.set(id, false)); },
    skip(id) { keep(() => DailyActions.skip(id)); },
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
