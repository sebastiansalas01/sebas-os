// SEBAS OS · pantalla de Finanzas (estilo Fintonic).
// Lee el libro ya categorizado del servicio privado (Cloudflare) con la clave del móvil,
// lo guarda en este dispositivo para verlo sin red y manda las recategorizaciones al Mac.
(function () {
  'use strict';
  const F = globalThis.SebasFinanzas;
  const K = {key: 'sebasFinanzasKeyV1', url: 'sebasFinanzasUrlV1', cache: 'sebasFinanzasCacheV1', ui: 'sebasFinanzasUiV1', fix: 'sebasFinanzasFixV1', budget: 'sebasFinanzasBudgetV1', manual: 'sebasFinanzasProximosV1', nopago: 'sebasFinanzasNoPagoV1', edits: 'sebasFinanzasEditsV1'};
  const DEFAULT_URL = 'https://sebas-os-finanzas.inessevilla.workers.dev';
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const eur = (n, sign = false) => (sign && n > 0 ? '+' : '') + (n < 0 ? '−' : '') + Math.abs(n || 0).toLocaleString('es-ES', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' €';
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const monthName = m => m ? MESES[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4) : 'Todo';
  const dayName = d => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', {weekday: 'short', day: 'numeric', month: 'short'});

  const S = {data: get(K.cache, null), loading: false, error: '', ui: Object.assign({month: '', scope: 'todo', cat: '', open: null, learn: true, q: '', tab: 'mov', kind: '', more: 0, editing: ''}, get(K.ui, {}))};

  // Correcciones hechas aquí que el Mac todavía no ha aprendido: se aplican encima del libro.
  function rows() {
    let list = S.data?.rows || [];
    const generated = Date.parse(S.data?.generated || 0);
    for (const f of get(K.fix, [])) if (f.at > generated) list = F.applyLocal(list, f.row, f.cat, f.learn);
    return list;
  }

  async function load(force) {
    const key = get(K.key, '');
    if (!key || S.loading) return;
    if (!force && S.data && Date.now() - Date.parse(S.data._fetched || 0) < 5 * 60e3) return;
    S.loading = true; S.error = ''; render();
    try {
      const r = await fetch(get(K.url, DEFAULT_URL) + '/api/finanzas', {headers: {Authorization: 'Bearer ' + key}, cache: 'no-store'});
      if (r.status === 401) throw Error('La clave no es válida. Vuelve a vincular.');
      if (!r.ok) throw Error('El servicio respondió ' + r.status);
      const d = await r.json();
      d._fetched = new Date().toISOString();
      S.data = d; put(K.cache, d);
      const gen = Date.parse(d.generated || 0);
      put(K.fix, get(K.fix, []).filter(f => f.at > gen));
    } catch (e) { S.error = e.message === 'Failed to fetch' ? 'Sin conexión: muestro lo último guardado.' : e.message; }
    S.loading = false; render();
  }

  function saveUi() { put(K.ui, {month: S.ui.month, scope: S.ui.scope, learn: S.ui.learn, tab: S.ui.tab}); }

  function donut(cats, total) {
    if (!total) return '';
    let a = 0;
    const R = 46, C = 2 * Math.PI * R;
    const segs = cats.slice(0, 8).map((c, i) => {
      const part = Math.abs(c.total) / total, len = part * C;
      const seg = `<circle r="${R}" cx="60" cy="60" fill="none" stroke="${PALETTE[i % PALETTE.length]}" stroke-width="16" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-a).toFixed(2)}" transform="rotate(-90 60 60)"/>`;
      a += len; return seg;
    }).join('');
    return `<svg class="fz-donut" viewBox="0 0 120 120" aria-hidden="true"><circle r="${R}" cx="60" cy="60" fill="none" stroke="var(--line)" stroke-width="16"/>${segs}<text x="60" y="56" text-anchor="middle" class="fz-donut-k">Gastos</text><text x="60" y="72" text-anchor="middle" class="fz-donut-v">${Math.round(total).toLocaleString('es-ES')} €</text></svg>`;
  }
  const PALETTE = ['#176c7a', '#e6a23b', '#249887', '#7561d8', '#f06b72', '#28586c', '#9bb5c4', '#c98b6b'];

  function linkScreen() {
    return `<section class="card fz-link"><span class="eyebrow">FINANZAS</span><h2>Activa tus finanzas</h2>
      <p class="muted">Se activa sola en unos segundos, no tienes que hacer nada. ${pairState === 'pidiendo' ? '⏳ Esperando la aprobación de tu Mac…' : ''}</p>
      <details class="fz-small"><summary class="muted">Tengo un código o la clave</summary>
      <input id="fz-code" inputmode="numeric" pattern="[0-9]*" maxlength="7" autocomplete="one-time-code" placeholder="123456" aria-label="Código de 6 cifras" class="fz-code">
      <div class="actions"><button onclick="SebasFinanzasUI.code()">Activar con código</button></div>
      <div class="actions"><button onclick="SebasFinanzasUI.pasteLink()">Pegar clave y activar</button></div>
      <input id="fz-key" type="password" autocomplete="off" placeholder="Pega la clave" aria-label="Clave de finanzas">
      <div class="actions"><button onclick="SebasFinanzasUI.link()">Activar</button></div></details>
      ${S.error ? `<p class="fz-err">${esc(S.error)}</p>` : ''}</section>`;
  }

  // Color estable por categoría (círculos de icono, como Fintonic).
  const catColor = id => { const i = F.CATEGORIES.findIndex(c => c.id === id); return PALETTE[(i < 0 ? 0 : i) % PALETTE.length]; };
  const ico = cat => `<span class="fz-ico" style="--c:${catColor(cat)}">${F.BY_ID[cat]?.icon || '•'}</span>`;
  const monthsBack = (m, n) => { const out = []; let [y, mo] = m.split('-').map(Number); for (let i = 0; i < n; i++) { mo--; if (!mo) { mo = 12; y--; } out.push(y + '-' + String(mo).padStart(2, '0')); } return out; };
  const curMonth = () => new Date().toISOString().slice(0, 7);
  // Presupuestos: los topes de tus fijos (súper, comer fuera, transporte) y encima lo que cambies en el móvil.
  const budgets = () => {
    const base = {};
    for (const f of S.data?.fijos || []) if (f.presupuesto && f.eur > 0) base[F.canon ? F.canon(f.cat) : f.cat] = Math.round(f.eur);
    return {...base, ...get(K.budget, {})};
  };

  // Las comisiones de Wise se muestran dentro de su pago, no como líneas sueltas.
  function fold(list, all) {
    const fees = {};
    for (const r of all) if (r.parent) fees[r.parent] = (fees[r.parent] || 0) + (r.eur || 0);
    const refs = new Set(all.map(r => r.ref).filter(Boolean));
    return list.filter(r => !(r.parent && refs.has(r.parent))).map(r => fees[r.ref] ? {...r, fee: Math.round(fees[r.ref] * 100) / 100} : r);
  }

  function scopedRows(all) {
    const scope = S.ui.scope;
    return all.filter(r => scope === 'todo' || r.group === scope || (scope === 'klimb' && r.cat === 'ingresos.klimb') || (scope === 'personal' && r.group === 'ingresos' && r.cat !== 'ingresos.klimb'));
  }

  // Media de gasto por categoría de los 3 meses anteriores al mes dado.
  // Media de los 3 meses anteriores, solo con meses completos: el mes en que empiezan tus datos no cuenta.
  function averages(scoped, m) {
    const first = (S.data?.rows || []).reduce((a, r) => !a || r.date < a ? r.date : a, '');
    const prev = monthsBack(m || curMonth(), 3).filter(pm => !first || first <= pm + '-03'), out = {};
    for (const pm of prev) for (const c of F.summary(scoped, pm).cats) if (c.total < 0) out[c.cat] = (out[c.cat] || 0) - c.total / prev.length;
    return out;
  }
  // Lo que ya sabes que vas a pagar cada mes en cada categoría (alquiler, facturas, suscripciones…).
  const fixedByCat = () => {
    const out = {};
    for (const f of S.data?.fijos || []) if (!f.presupuesto && f.eur > 0 && f.cat) out[f.cat] = (out[f.cat] || 0) + f.eur;
    return out;
  };

  // Pagos que se repiten: mismo comercio con gasto en al menos 3 de los últimos 4 meses.
  function recurring(scoped) {
    const ms = [curMonth(), ...monthsBack(curMonth(), 3)], seen = {};
    for (const r of scoped) {
      if (r.eur == null || r.eur >= 0 || r.parent || r.merchant === 'Comisión Wise' || r.group === 'interno' || r.cat === 'personal.personas') continue;
      const mo = r.date.slice(0, 7); if (!ms.includes(mo)) continue;
      const x = seen[r.key] ||= {key: r.key, merchant: r.merchant, cat: r.cat, months: new Set(), total: 0, last: r.date};
      x.months.add(mo); x.total += -r.eur; if (r.date > x.last) x.last = r.date;
    }
    return Object.values(seen).filter(x => x.months.size >= 3).map(x => ({...x, avg: x.total / x.months.size})).sort((a, b) => b.avg - a.avg);
  }

  // Próximos pagos: lo que se repite (con su ritmo) + lo que añades a mano.
  const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const todayStr = () => new Date().toISOString().slice(0, 10);
  // Próximos: solo tus pagos fijos (lista que me diste), lo confirmado por email y lo que añades tú. Nada adivinado.
  // Hasta el final del mes que viene.
  const eomOf = (d, plus = 0) => { const [y, m] = d.split('-').map(Number); return new Date(Date.UTC(y, m + plus, 0)).toISOString().slice(0, 10); };
  const MES = d => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', {month: 'long'});
  // Gasto habitual al mes (personal y KLIMB): últimos 60 días, sin pagos fijos, sin pagos a personas
  // y sin compras sueltas de más de 150 €. Se puede cambiar con el lápiz.
  function habitual(scoped) {
    const fk = new Set((S.data?.fijos || []).map(f => f.key).filter(Boolean)), since = addDays(todayStr(), -60), g = {personal: 0, klimb: 0};
    for (const r of scoped) {
      if (r.date < since || r.eur == null || !(r.group in g) || r.cat === 'personal.personas' || r.cat === 'klimb.mentoria' || fk.has(r.key) || (!r.parent && r.eur < -150)) continue;
      g[r.group] -= r.eur;
    }
    const ed = get(K.edits, {});
    return ['personal', 'klimb'].map(k => ({k, key: 'hab:' + k, who: k === 'klimb' ? 'Gasto habitual de KLIMB' : 'Gasto habitual personal',
      mes: ed['hab:' + k]?.amount != null ? Math.abs(ed['hab:' + k].amount) : S.data?.habitual?.[k] != null ? Number(S.data.habitual[k]) : Math.max(0, Math.round(g[k] / 2)),
      editado: ed['hab:' + k]?.amount != null || S.data?.habitual?.[k] != null, habitual: true}));
  }
  function nextDate(dia, from) {
    const [y, m] = from.split('-').map(Number);
    const mk = (yy, mm) => { const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate(); return `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(dia, last)).padStart(2, '0')}`; };
    let d = mk(y, m); if (d < from) d = m === 12 ? mk(y + 1, 1) : mk(y, m + 1);
    return d;
  }
  function upcoming(scoped) {
    const today = todayStr(), end = eomOf(today, 1), out = [];
    const off = new Set([...get(K.nopago, []), ...(S.data?.descartados || [])]);
    for (const f of S.data?.fijos || []) {
      const key = 'fijo:' + f.who;
      if (off.has(key) || f.eur == null || !f.dia) continue;
      // Si ya lo pagaste este ciclo (movimiento parecido en los últimos 20 días), toca el siguiente.
      // Primero por nombre (el Mac ya marca qué cargo es de qué fijo); si nadie más comparte su comercio, también por comercio.
      const shared = (S.data?.fijos || []).some(o => o !== f && o.key && o.key === f.key);
      const paid = scoped.filter(r => r.eur < 0 && r.date > addDays(today, -20) && (r.fijo === f.who || (!r.fijo && f.key && !shared && r.key === f.key))).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
      let d = nextDate(f.dia, paid ? addDays(paid.date, 5) : today);
      for (let n = 0; d <= end && n < 3; n++) {
        out.push({who: f.who, key, cat: f.cat, amount: -Math.round(f.eur * 100) / 100, orig: f.currency !== 'EUR' ? `${f.amount} ${f.currency}` : '', date: d, dia: f.dia, note: f.nota || '', fijo: true, paid: paid?.date || '', fuente: f.fuente || ''});
        d = nextDate(f.dia, addDays(d, 1));
      }
    }
    for (const x of S.data?.proximos || []) if (x.date >= addDays(today, -3) && !off.has('conf:' + x.who)) out.push({who: x.who, key: 'conf:' + x.who, amount: Number(x.amount) || 0, porConfirmar: !!x.porConfirmar, date: x.date, note: x.note || '', fuente: x.fuente || '', fechaAprox: !!x.fechaAprox, confirmed: !x.porConfirmar, id: ''});
    for (const x of get(K.manual, [])) if (x.date >= addDays(today, -7)) out.push({...x, key: 'man:' + x.id, manual: true});
    const ed = get(K.edits, {});
    for (const x of out) { const e = ed[x.key]; if (e && e.until >= todayStr()) { if (e.amount != null) { x.amount = e.amount; x.porConfirmar = false; } if (e.date && !x.fijo) x.date = e.date; x.editado = true; } }
    return out.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  }
  const balanceNow = () => (S.data?.accounts || []).reduce((n, a) => n + (a.eur || 0), 0);

  function nextTab(scoped) {
    const list = upcoming(scoped), now = balanceNow();
    const ins = list.filter(x => x.amount > 0 || (x.porConfirmar && x.key.startsWith('conf:')));
    const ed = get(K.edits, {}), off = new Set([...get(K.nopago, []), ...(S.data?.descartados || [])]);
    const fijos = (S.data?.fijos || []).filter(f => f.eur != null && !off.has('fijo:' + f.who)).map(f => {
      const key = 'fijo:' + f.who, e = ed[key];
      return {who: f.who, key, cat: f.cat, amount: e?.amount != null ? e.amount : -Math.round(f.eur * 100) / 100, dia: f.dia, date: f.dia ? nextDate(f.dia, todayStr()) : '',
        orig: f.currency !== 'EUR' && !f.calculado ? `${f.amount} ${f.currency}` : '', note: f.nota || '', fijo: true, presupuesto: !!f.presupuesto, calculado: !!f.calculado, fuente: f.fuente || '', editado: !!e};
    });
    const outs = list.filter(x => !x.fijo && x.amount < 0);
    S.ui.upList = [...ins, ...outs, ...fijos];
    const totIn = ins.reduce((n, x) => n + x.amount, 0);
    const pencil = (x, who) => `<button class="fz-edit" onclick="SebasFinanzasUI.whatIs(${S.ui.upList.indexOf(x)})" aria-label="Corregir ${esc(who)}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>`;
    const inRow = x => `<div class="fz-up in"><span class="fz-ico" style="--c:#249887">💶</span>
      <span class="fz-cn"><b>${esc(x.who)}</b><small>${x.fechaAprox ? 'hacia el ' : ''}${dayName(x.date)}</small></span>
      ${x.porConfirmar ? '<b class="fz-tbd">por confirmar</b>' : `<b class="pos">${eur(x.amount, true)}</b>`}${pencil(x, x.who)}</div>`;
    const fxRow = x => `<div class="fz-up">${ico(x.cat)}<span class="fz-cn"><b>${esc(x.who)}</b><small>${x.presupuesto ? (x.calculado ? 'media al mes' : 'tope al mes') : (x.calculado ? 'media · ' : '') + 'día ' + x.dia}${x.orig ? ' · ' + esc(x.orig) : ''}</small></span><b>${eur(x.amount)}</b>${pencil(x, x.who)}</div>`;
    const box = (g, name) => { const l = fijos.filter(x => (x.cat || '').startsWith(g + '.')); return {l, name, tot: l.reduce((n, x) => n - x.amount, 0)}; };
    const boxes = [box('personal', 'Personales'), box('klimb', 'KLIMB')];
    return `<section class="card fz-forecast">
        <span class="eyebrow">TE VA A ENTRAR</span>
        <div class="fz-in-big"><b class="pos">${eur(totIn, true)}</b><small>Saldo hoy ${eur(now)} · con lo que entra ${eur(now + totIn)}</small></div>
        ${ins.map(inRow).join('') || '<p class="muted">Nada pendiente de cobro.</p>'}
        <div class="fz-in-add"><button class="fz-chip on" onclick="SebasFinanzasUI.addNext('in')">+ Cobro</button></div>
        ${S.ui.adding === 'in' ? addForm('in') : ''}
      </section>
      ${outs.length ? `<section class="card fz-cats"><div class="fz-head"><h2>Pendiente de pagar</h2></div>${outs.map(x => `<div class="fz-up"><span class="fz-ico" style="--c:#e6a23b">🧾</span><span class="fz-cn"><b>${esc(x.who)}</b><small>${dayName(x.date)}</small></span><b>${eur(x.amount)}</b>${pencil(x, x.who)}</div>`).join('')}</section>` : ''}
      ${S.ui.what != null && S.ui.upList[S.ui.what] ? whatSheet(S.ui.upList[S.ui.what]) : S.ui.sentWhat ? `<p class="fz-ok">✓ ${esc(S.ui.sentWhat)}</p>` : ''}
      <div class="fz-fixed2">${boxes.map(b => `<section class="card"><span class="eyebrow">GASTOS FIJOS MENSUALES<br>${b.name.toUpperCase()}</span><b class="fz-fx-tot">${eur(-b.tot)}</b><small class="muted">al mes</small></section>`).join('')}
        <section class="card fz-fx-all"><span class="eyebrow">GASTO FIJO TOTAL</span><b>${eur(-boxes.reduce((n, b) => n + b.tot, 0))}<small class="muted"> al mes</small></b></section></div>
      ${boxes.map(b => `<section class="card fz-cats"><div class="fz-head"><h2>Fijos ${b.name === "KLIMB" ? "KLIMB" : "personales"}</h2>${b.name === 'Personales' ? `<button class="fz-chip on fz-chip-out" onclick="SebasFinanzasUI.addNext('out')">+ Pago</button>` : ''}</div>
        ${b.name === 'Personales' && S.ui.adding === 'out' ? addForm('out') : ''}${b.l.map(fxRow).join('') || '<p class="muted">Ninguno.</p>'}</section>`).join('')}`;
  }

  // Ventana del lápiz: qué es, de dónde sale y cómo corregirlo.
  function whatSheet(x) {
    const why = x.habitual ? `<p>Es lo que sueles gastar al mes en ${x.k === 'klimb' ? 'KLIMB (anuncios, producto, herramientas)' : 'tu día a día (súper, comer fuera, transporte, compras…)'}, ${x.editado ? 'según la cifra que pusiste tú' : 'calculado con tus últimos 60 días sin pagos fijos, sin pagos a personas y sin compras sueltas de más de 150 €'}. Pon tu cifra si no te cuadra.</p>`
      : x.presupuesto ? `<p>${esc(x.note || 'Presupuesto mensual.')}</p><p class="muted">Cuenta como gasto fijo del mes y es también tu presupuesto en la pestaña Presupuestos.</p>`
      : x.fijo ? `<p>Es uno de tus <b>pagos fijos</b>${x.fuente === 'KLIMB' ? ' de <b>KLIMB</b> (sale de la app de KLIMB y se actualiza solo)' : ''}: se paga el día ${x.dia} de cada mes${x.orig ? ` (${esc(x.orig)}, al cambio de hoy)` : ''}.${x.paid ? ` El último lo pagaste el ${dayName(x.paid)}.` : ''}</p>${x.note ? `<p class="muted">${esc(x.note)}</p>` : ''}`
      : x.confirmed ? `<p><b>${x.fechaAprox ? 'Importe confirmado' : 'Confirmado'}</b>${x.fuente ? ' por ' + esc(x.fuente) : ''}${x.fechaAprox ? '; la fecha es aproximada (según cada cuánto te paga Shopify)' : ''}. Se actualiza solo.</p>${x.note ? `<p class="muted">${esc(x.note)}</p>` : ''}`
      : `<p>Lo <b>añadiste tú</b> a mano.</p>${x.note ? `<p class="muted">${esc(x.note)}</p>` : ''}`;
    return `<div class="fz-sheet-bg" onclick="SebasFinanzasUI.whatIs(null)"></div>
    <div class="fz-sheet" role="dialog" aria-modal="true" aria-label="Corregir ${esc(x.who)}">
      <div class="fz-sheet-h"><div><small>${x.habitual || !x.date ? 'AL MES' : (x.amount > 0 ? 'COBRO' : 'PAGO') + ' · ' + dayName(x.date)}</small><h3>${esc(x.who)}</h3></div><b class="${x.amount > 0 ? 'pos' : ''}">${x.habitual ? eur(-x.mes) : eur(x.amount, true)}</b></div>
      ${why}
      ${S.ui.sentWhat ? `<p class="fz-ok">✓ ${esc(S.ui.sentWhat)}</p>` : `
      <div class="fz-fixbox">
        <div class="fz-editrow"><label>Importe (€)<input id="fz-e-amt" type="number" inputmode="decimal" step="0.01" value="${x.porConfirmar ? '' : Math.abs(x.habitual ? x.mes : x.amount).toFixed(2)}" placeholder="0,00"></label>
          ${x.fijo || x.habitual ? '' : `<label>Fecha<input id="fz-e-date" type="date" value="${x.date}"></label>`}</div>
        <textarea id="fz-why" rows="2" placeholder="Algo más (opcional): «se paga el día 5», «ya está pagado»…"></textarea>
        <button class="primary" onclick="SebasFinanzasUI.askFix(false)">Guardar</button>
        ${x.habitual ? '' : x.manual ? `<button onclick="SebasFinanzasUI.delNext('${esc(x.id)}');SebasFinanzasUI.whatIs(null)">Borrar</button>` : '<button onclick="SebasFinanzasUI.askFix(true)">No lo pago / no lo cobro · quitar</button>'}</div>`}
    </div>`;
  }
  const catName = c => F.BY_ID?.[c]?.name || c || '';
  async function sendAsk(p) {
    try {
      const r = await fetch(get(K.url, DEFAULT_URL) + '/api/finanzas/peticiones', {method: 'POST', headers: {Authorization: 'Bearer ' + get(K.key, ''), 'Content-Type': 'application/json'}, body: JSON.stringify(p)});
      return r.ok;
    } catch { return false; }
  }

  const addForm = kind => `<div class="fz-addform">
      <input id="fz-n-who" placeholder="${kind === 'in' ? 'Quién (p. ej. Shopify, un cliente)' : 'Qué (p. ej. alquiler)'}" autocomplete="off">
      <div><input id="fz-n-eur" type="number" inputmode="decimal" step="0.01" placeholder="Importe €"><input id="fz-n-date" type="date" value="${addDays(todayStr(), 7)}"></div>
      <input id="fz-n-note" placeholder="Nota (opcional)" autocomplete="off">
      <div class="fz-bedit"><button class="primary" onclick="SebasFinanzasUI.saveNext('${kind}')">Guardar</button><button onclick="SebasFinanzasUI.addNext('')">Cancelar</button></div></div>`;

  function header(all, scoped, m, months) {
    const s = F.summary(scoped, m);
    const mi = months.indexOf(m), prev = months[mi + 1], next = mi > 0 ? months[mi - 1] : '';
    const accts = (S.data?.accounts || []).filter(a => a.eur != null);
    const total = accts.reduce((n, a) => n + a.eur, 0);
    const isNow = m === curMonth();
    const day = new Date().getDate(), dim = new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
    const forecast = isNow && day > 3 ? s.spend / day * dim : null;
    return `
      ${accts.length && S.ui.scope === 'todo' ? `<section class="card fz-balance"><span class="eyebrow">SALDO EN WISE</span><div class="fz-bal">${eur(total)}</div>
        <div class="fz-accts">${Object.entries(accts.reduce((o, a) => (o[a.currency] = (o[a.currency] || 0) + a.balance, o), {})).map(([c, v]) => `<span>${v.toLocaleString('es-ES', {minimumFractionDigits: 2, maximumFractionDigits: 2})} ${c}</span>`).join('')}</div>
        <p class="fz-small muted">Saldo de ${accts.length} cuentas a ${new Date(accts.map(a => a.at).filter(Boolean).sort().pop() || Date.now()).toLocaleString('es-ES', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})} · en euros al cambio del día</p></section>` : ''}
      <div class="fz-top">
        <button class="fz-arrow" ${prev ? `onclick="SebasFinanzasUI.month('${prev}')"` : 'disabled'} aria-label="Mes anterior">‹</button>
        <span class="fz-month">${monthName(m)}</span>
        <button class="fz-arrow" ${next ? `onclick="SebasFinanzasUI.month('${next}')"` : 'disabled'} aria-label="Mes siguiente">›</button>
      </div>
      <div class="fz-seg" role="tablist">${[['todo', 'Todo'], ['personal', 'Personal'], ['klimb', 'KLIMB']].map(([k, n]) => `<button role="tab" aria-selected="${S.ui.scope === k}" onclick="SebasFinanzasUI.scope('${k}')">${n}</button>`).join('')}</div>
      <section class="card fz-hero">
        <span class="eyebrow">${S.ui.scope === 'klimb' ? 'RESULTADO KLIMB' : 'BALANCE DEL MES'}</span>
        <div class="fz-net ${s.net < 0 ? 'neg' : 'pos'}">${eur(s.net, true)}</div>
        <div class="fz-io">
          <div><small>Ingresos</small><b>${eur(s.income)}</b></div>
          <div><small>Gastos</small><b>${eur(-s.spend)}</b></div>
        </div>
        ${forecast ? `<p class="fz-delta">A este ritmo, este mes gastarás unos ${eur(forecast).replace(',00', '')}</p>` : ''}
        ${S.ui.scope === 'todo' ? `<div class="fz-split"><span style="--c:${F.GROUPS.personal.color}">Personal ${eur(F.summary(all, m).groups.personal || 0)}</span><span style="--c:${F.GROUPS.klimb.color}">KLIMB ${eur(F.summary(all, m).groups.klimb || 0)}</span></div>` : ''}
      </section>
      <div class="fz-tabs" role="tablist">${[['mov', 'Movimientos'], ['prox', 'Próximos'], ['ana', 'Análisis'], ['pre', 'Presupuestos']].map(([k, n]) => `<button role="tab" aria-selected="${S.ui.tab === k}" onclick="SebasFinanzasUI.tab('${k}')">${n}</button>`).join('')}</div>`;
  }

  const movRow = r => `<div class="fz-mov" role="button" tabindex="0" onclick="SebasFinanzasUI.open('${esc(r.id)}')">
        ${ico(r.cat)}
        <span class="fz-mn"><b>${esc(r.merchant)}</b><button class="fz-catchip" onclick="event.stopPropagation();SebasFinanzasUI.open('${esc(r.id)}')">${esc(F.BY_ID[r.cat].name)}${r.group === 'klimb' ? ' · KLIMB' : ''} ▾</button>${r.pending ? '<small>pendiente</small>' : ''}</span>
        <span class="fz-amt ${r.amount >= 0 ? 'pos' : ''}">${eur(r.eur ?? r.amount, true)}${r.currency !== 'EUR' ? `<small>${r.amount.toLocaleString('es-ES')} ${r.currency}</small>` : ''}${r.fee ? `<small>comisión ${eur(r.fee)}</small>` : ''}</span></div>`;
  // Al tocar una categoría o comercio, sus movimientos se abren justo debajo, sin cambiar de pantalla.
  const peekKey = k => S.ui.peek === k;
  function peekList(k, list) {
    if (!peekKey(k)) return '';
    const l = [...list].sort((a, b) => b.date.localeCompare(a.date) || a.amount - b.amount), max = S.ui.peekMore || 30;
    return `<div class="fz-peek">${l.slice(0, max).map(r => `<div class="fz-peekday">${dayName(r.date)}</div>` + movRow(r)).join('') || '<p class="muted">Sin movimientos este mes.</p>'}
      ${l.length > max ? `<button class="fz-more" onclick="SebasFinanzasUI.peekMore()">Ver ${Math.min(30, l.length - max)} más</button>` : ''}
      <button class="fz-peekclose" onclick="SebasFinanzasUI.peek('${esc(k).replace(/'/g, '&#39;')}')">▲ Cerrar</button></div>`;
  }
  const peekBtn = k => `SebasFinanzasUI.peek('${esc(k).replace(/'/g, '&#39;')}')`;

  function movesTab(all, scoped, m) {
    let list = fold(scoped.filter(r => r.date.startsWith(m)), all);
    const review = list.filter(r => r.source === 'sin regla' || r.cat.endsWith('.otros')).length;
    if (S.ui.kind === 'out') list = list.filter(r => r.amount < 0);
    if (S.ui.kind === 'in') list = list.filter(r => r.amount > 0);
    if (S.ui.kind === 'rev') list = list.filter(r => r.source === 'sin regla' || r.cat.endsWith('.otros'));
    if (S.ui.cat) list = list.filter(r => r.cat === S.ui.cat);
    if (S.ui.q) { const q = S.ui.q.toLowerCase(); list = list.filter(r => r.merchant.toLowerCase().includes(q) || (F.BY_ID[r.cat]?.name || '').toLowerCase().includes(q)); }
    const shown = list.slice(0, S.ui.more || 30);
    const byDay = {};
    for (const r of shown) (byDay[r.date] ||= []).push(r);
    const chip = (k, n) => `<button class="fz-chip ${S.ui.kind === k ? 'on' : ''}" onclick="SebasFinanzasUI.kind('${k}')">${n}</button>`;
    const back = S.ui.back ? `<button class="fz-back" onclick="SebasFinanzasUI.back()">← Volver a ${{ana: 'Análisis', pre: 'Presupuestos', prox: 'Próximos'}[S.ui.back.tab] || 'donde estabas'}</button>` : '';
    return `${back}<section class="card fz-moves">
      <input class="fz-search" type="search" placeholder="Buscar comercio o categoría" value="${esc(S.ui.q)}" oninput="SebasFinanzasUI.search(this.value)" aria-label="Buscar">
      <div class="fz-chips">${chip('', 'Todos')}${chip('out', 'Gastos')}${chip('in', 'Ingresos')}${review ? chip('rev', '¿Revisar? ' + review) : ''}${S.ui.cat ? `<button class="fz-chip on" onclick="SebasFinanzasUI.cat('')">${esc(F.BY_ID[S.ui.cat]?.name)} ✕</button>` : ''}</div>
      ${Object.entries(byDay).map(([d, rs]) => `<div class="fz-day"><span>${dayName(d)}</span><span>${eur(rs.reduce((n, r) => n + (r.eur || 0) + (r.fee || 0), 0), true)}</span></div>` + rs.map(movRow).join('')).join('') || '<p class="muted">Nada que mostrar.</p>'}
      ${list.length > shown.length ? `<button class="fz-more" onclick="SebasFinanzasUI.more()">Ver ${Math.min(30, list.length - shown.length)} más</button>` : ''}
    </section>`;
  }

  function analysisTab(all, scoped, m, months) {
    const s = F.summary(scoped, m);
    const spendCats = s.cats.filter(c => c.total < 0);
    const incomeCats = s.cats.filter(c => c.total > 0).sort((a, b) => b.total - a.total);
    const avg = averages(scoped, m);
    const trend = [m, ...monthsBack(m, 5)].reverse().map(x => ({m: x, ...F.summary(scoped, x)}));
    const top = Math.max(1, ...trend.map(t => Math.max(t.income, t.spend)));
    const merchants = s.merchants.filter(x => x.total < 0 && !x.cat.startsWith('interno') && x.merchant !== 'Comisión Wise').slice(0, 8);
    const mrows = fold(scoped.filter(r => r.date.startsWith(m)), all);
    return `<section class="card fz-cats">
        <h2>¿En qué se va?</h2><p class="muted fz-small">▲▼ comparado con tu media de los 3 meses anteriores</p>
        <div class="fz-chart">${donut(spendCats, s.spend)}
          <div class="fz-catlist">${spendCats.map((c, i) => { const a = avg[c.cat], d = a ? Math.round((-c.total - a) / a * 100) : null; return `<button class="fz-cat ${peekKey('c:' + c.cat) ? 'open' : ''}" onclick="${peekBtn('c:' + c.cat)}" aria-expanded="${peekKey('c:' + c.cat)}">
            <span class="fz-dot" style="background:${PALETTE[i % PALETTE.length]}"></span>${ico(c.cat)}
            <span class="fz-cn">${esc(c.name)}<small>${c.n} mov. · ${s.spend ? Math.round(-c.total / s.spend * 100) : 0} %${d != null && Math.abs(d) >= 10 ? ` · <i class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)} %</i>` : ''}</small></span>
            <b>${eur(c.total)}</b></button>${peekList('c:' + c.cat, mrows.filter(r => r.cat === c.cat))}`; }).join('') || '<p class="muted">Sin gastos en este periodo.</p>'}</div>
        </div>
      </section>
      <section class="card fz-trend"><h2>Últimos 6 meses</h2>
        <div class="fz-bars">${trend.map(t => `<button class="fz-barcol ${t.m === m ? 'on' : ''}" onclick="SebasFinanzasUI.month('${t.m}')" aria-label="${monthName(t.m)}"><span class="fz-barpair"><i class="in" style="height:${(t.income / top * 100).toFixed(1)}%"></i><i class="out" style="height:${(t.spend / top * 100).toFixed(1)}%"></i></span><small>${MESES[+t.m.slice(5, 7) - 1].slice(0, 3)}</small></button>`).join('')}</div>
        <div class="fz-legend"><span class="in">Ingresos</span><span class="out">Gastos</span></div>
      </section>
      ${merchants.length ? `<section class="card fz-cats"><h2>Dónde más gastas</h2><div class="fz-catlist">${merchants.map(x => `<button class="fz-cat ${peekKey('m:' + x.merchant) ? 'open' : ''}" onclick="${peekBtn('m:' + x.merchant)}">${ico(x.cat)}<span class="fz-cn">${esc(x.merchant)}<small>${x.n} pagos · ${esc(F.BY_ID[x.cat]?.name)}</small></span><b>${eur(x.total)}</b></button>${peekList('m:' + x.merchant, mrows.filter(r => r.merchant === x.merchant))}`).join('')}</div></section>` : ''}
      ${incomeCats.length ? `<section class="card fz-cats"><h2>De dónde entra</h2><div class="fz-catlist">${incomeCats.map(c => `<button class="fz-cat ${peekKey('i:' + c.cat) ? 'open' : ''}" onclick="${peekBtn('i:' + c.cat)}">${ico(c.cat)}<span class="fz-cn">${esc(c.name)}<small>${c.n} mov.</small></span><b class="pos">${eur(c.total, true)}</b></button>${peekList('i:' + c.cat, mrows.filter(r => r.cat === c.cat))}`).join('')}</div></section>` : ''}`;
  }

  function budgetTab(all, scoped, m) {
    const s = F.summary(scoped, m), avg = averages(scoped, m), own = budgets(), mineAll = get(K.budget, {});
    const spent = Object.fromEntries(s.cats.filter(c => c.total < 0).map(c => [c.cat, -c.total]));
    const bar = (sp, lim) => { const p = lim ? sp / lim : 1; return `<div class="fz-prog ${p > 1 ? 'over' : p > .8 ? 'warn' : ''}"><i style="width:${Math.min(100, p * 100).toFixed(1)}%"></i></div>`; };
    const fixed = fixedByCat();
    const group = g => F.CATEGORIES.filter(c => c.group === g && c.id !== 'personal.personas' && (own[c.id] || fixed[c.id] || spent[c.id]))
      .map(c => ({c, spent: spent[c.id] || 0, limit: own[c.id] || (fixed[c.id] ? Math.ceil(fixed[c.id]) : Math.ceil((avg[c.id] || 0) / 10) * 10), mine: !!mineAll[c.id], tope: !!own[c.id] && !mineAll[c.id], fijo: !own[c.id] && !!fixed[c.id]}))
      .filter(x => x.limit > 0 || x.spent > 0).sort((a, b) => b.limit - a.limit);
    const mrows = fold(scoped.filter(r => r.date.startsWith(m)), all);
    const row = x => `<div class="fz-brow">
          <button class="fz-bhead" onclick="${peekBtn('b:' + x.c.id)}" aria-expanded="${peekKey('b:' + x.c.id)}">${ico(x.c.id)}<span class="fz-cn">${esc(x.c.name)}<small>${x.mine ? 'tu límite' : x.tope ? 'tu tope' : x.fijo ? 'tus gastos fijos' : x.limit ? 'tu media' : 'primer mes con gasto'}</small></span><b>${eur(x.spent).replace(',00', '')} <small>${x.limit ? '/ ' + eur(x.limit).replace(',00', '') : 'sin media aún'}</small></b></button>
          ${bar(x.spent, x.limit)}
          ${peekKey('b:' + x.c.id) && S.ui.editing !== x.c.id ? `<button class="fz-linkbtn" onclick="SebasFinanzasUI.editBudget('${x.c.id}')">Cambiar el límite</button>` : ''}
          ${peekList('b:' + x.c.id, mrows.filter(r => r.cat === x.c.id && r.amount < 0))}
          ${S.ui.editing === x.c.id ? `<div class="fz-bedit"><input id="fz-blimit" type="number" inputmode="decimal" min="0" step="10" value="${x.limit}" aria-label="Límite en euros"><button class="primary" onclick="SebasFinanzasUI.saveBudget('${x.c.id}')">Guardar</button>${x.mine ? `<button onclick="SebasFinanzasUI.saveBudget('${x.c.id}',true)">Quitar mi límite</button>` : ''}</div>` : ''}
        </div>`;
    const block = (g, name) => {
      const l = group(g); if (!l.length) return '';
      const lim = l.reduce((n, x) => n + x.limit, 0), sp = l.reduce((n, x) => n + x.spent, 0);
      return `<section class="card fz-budget"><div class="fz-head"><h2>${name}</h2></div>
        <div class="fz-btotal"><b>${eur(sp)}</b><span>de ${eur(lim)}</span></div>${bar(sp, lim)}
        ${l.map(row).join('')}</section>`;
    };
    const fx = (S.data?.fijos || []).filter(f => f.eur != null);
    const fxBlock = (g, name) => { const l = fx.filter(f => (f.cat || '').startsWith(g + '.')).sort((a, b) => b.eur - a.eur); return l.length ? `<h3 class="fz-fx-h">${name} · ${eur(-l.reduce((n, f) => n + f.eur, 0))}/mes</h3>
        <div class="fz-catlist">${l.map(f => `<div class="fz-cat">${ico(f.cat)}<span class="fz-cn">${esc(f.who)}<small>${f.presupuesto ? (f.calculado ? 'media al mes' : 'tope al mes') : 'día ' + f.dia}</small></span><b>${eur(-f.eur)}</b></div>`).join('')}</div>` : ''; };
    const show = g => S.ui.scope === 'todo' || S.ui.scope === g;
    return `<p class="muted fz-small fz-bnote">Lo que llevas este mes en cada categoría frente a tu tope (súper, comer fuera, transporte), tus gastos fijos (casa, suscripciones…) o tu media de los últimos meses completos. Toca una para ver sus gastos o cambiar el límite.</p>
      ${show('personal') ? block('personal', 'Personal') : ''}${show('klimb') ? block('klimb', 'KLIMB') : ''}
      <section class="card fz-cats"><h2>Gastos fijos</h2>${show('personal') ? fxBlock('personal', 'Personal') : ''}${show('klimb') ? fxBlock('klimb', 'KLIMB') : ''}</section>`;
  }

  function screen() {
    if (!get(K.key, '')) return linkScreen();
    const all = rows();
    if (!all.length) return `<section class="card"><span class="eyebrow">FINANZAS</span><h2>${S.loading ? 'Cargando tus movimientos…' : 'Sin movimientos todavía'}</h2>${S.error ? `<p class="fz-err">${esc(S.error)}</p>` : ''}<div class="actions"><button onclick="SebasFinanzasUI.reload()">Reintentar</button><button onclick="SebasFinanzasUI.unlink()">Desvincular</button></div></section>`;
    const months = F.months(all);
    if (!S.ui.month || !months.includes(S.ui.month)) S.ui.month = months[0];
    const m = S.ui.month, scoped = scopedRows(all);
    const updated = S.data?.generated ? new Date(S.data.generated).toLocaleString('es-ES', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : '—';
    const body = S.ui.tab === 'prox' ? nextTab(scoped) : S.ui.tab === 'ana' ? analysisTab(all, scoped, m, months) : S.ui.tab === 'pre' ? budgetTab(all, scoped, m) : movesTab(all, scoped, m);
    return `<div class="fz">${header(all, scoped, m, months)}${body}
      <p class="fz-foot muted">Wise · solo lectura · actualizado el ${updated}${S.loading ? ' · actualizando…' : ''}${S.error ? ' · ' + esc(S.error) : ''}
        · <button class="fz-linkbtn" onclick="SebasFinanzasUI.reload()">Actualizar</button> · <button class="fz-linkbtn" onclick="SebasFinanzasUI.unlink()">Desvincular</button></p>
      ${S.ui.open ? sheet(all.find(r => r.id === S.ui.open)) : ''}
    </div>`;
  }

  function sheet(r) {
    if (!r) return '';
    const same = rows().filter(x => x.key === r.key && Math.sign(x.amount) === Math.sign(r.amount)).length;
    const groups = r.amount >= 0 ? ['ingresos', 'klimb', 'interno'] : ['personal', 'klimb', 'interno'];
    return `<div class="fz-sheet-bg" onclick="SebasFinanzasUI.close()"></div>
    <div class="fz-sheet" role="dialog" aria-modal="true" aria-label="Cambiar categoría">
      <div class="fz-grab"></div>
      <h2>${esc(r.merchant)}</h2>
      <p class="muted">${dayName(r.date)} · ${eur(r.eur ?? r.amount, true)}${r.currency !== 'EUR' ? ' · ' + r.amount + ' ' + r.currency : ''} · ahora: ${esc(F.BY_ID[r.cat].name)}</p>
      <label class="fz-learn"><input type="checkbox" ${S.ui.learn ? 'checked' : ''} onchange="SebasFinanzasUI.learn(this.checked)"> Aplicar a todos los de este comercio (${same}) y recordarlo</label>
      <button class="fz-linkbtn fz-all" onclick="SebasFinanzasUI.searchFor('${esc(r.merchant).replace(/'/g, '&#39;')}')">Ver todos los movimientos de este comercio</button>
      ${groups.map(g => `<div class="fz-gname">${F.GROUPS[g].name}</div><div class="fz-grid">${F.CATEGORIES.filter(c => c.group === g).map(c => `<button class="${c.id === r.cat ? 'on' : ''}" onclick="SebasFinanzasUI.set('${esc(r.id)}','${c.id}')"><span>${c.icon}</span>${esc(c.name)}</button>`).join('')}</div>`).join('')}
    </div>`;
  }

  function render() {
    if (typeof activeTab === 'undefined' || activeTab !== 'finanzas') return;
    const app = document.getElementById('app');
    if (!app) return;
    const y = globalThis.scrollY || 0;
    app.innerHTML = screen();
    globalThis.scrollTo?.(0, y);
  }

  async function sendFix(fix) {
    try {
      const r = await fetch(get(K.url, DEFAULT_URL) + '/api/finanzas/correcciones', {method: 'POST', headers: {Authorization: 'Bearer ' + get(K.key, ''), 'Content-Type': 'application/json'}, body: JSON.stringify(fix)});
      if (!r.ok) throw Error(String(r.status));
      fix.sent = true;
    } catch { fix.sent = false; }
    const all = get(K.fix, []), i = all.findIndex(x => x.at === fix.at);
    if (i >= 0) { all[i] = fix; put(K.fix, all); }
  }

  // ── Activación automática ─────────────────────────────────────────────
  // Sin clave, la app pide acceso a tu servidor y pregunta cada 5 s; cuando el Mac la aprueba,
  // recibe la clave y se conecta sola (finanzas, horas de KLIMB y copia de tus datos).
  let pairState = '';
  const pairId = () => {
    let id = get('sebasPairIdV1', '');
    if (!/^[a-z0-9]{16,40}$/.test(id)) { const b = new Uint8Array(12); crypto.getRandomValues(b); id = [...b].map(x => x.toString(36).padStart(2, '0')).join('').slice(0, 24); put('sebasPairIdV1', id); }
    return id;
  };
  const linked = key => {
    put(K.key, key); localStorage.removeItem('sebasPairIdV1'); pairState = 'ok'; S.error = '';
    load(true);
    try { globalThis.SebasFocus?.refresh?.(); } catch { /* nada */ }
    try { if (typeof view === 'function' && typeof activeTab !== 'undefined') view(activeTab, true); } catch { /* nada */ }
  };
  async function autoPair() {
    if (get(K.key, '')) return;
    const base = get(K.url, DEFAULT_URL), id = pairId(), start = Date.now();
    let asked = 0;
    pairState = 'pidiendo'; if (activeTabIsFinanzas()) render();
    while (!get(K.key, '') && Date.now() - start < 30 * 60e3) {
      try {
        if (Date.now() - asked > 5 * 60e3) { await fetch(base + '/api/emparejar/pedir', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id}), cache: 'no-store'}); asked = Date.now(); }
        const r = await fetch(base + '/api/emparejar/estado?id=' + id, {cache: 'no-store'});
        const d = r.ok ? await r.json() : {};
        if (d.listo && d.key) return linked(d.key);
      } catch { /* sin red: se reintenta */ }
      await new Promise(res => setTimeout(res, 5000));
    }
    pairState = '';
  }
  const activeTabIsFinanzas = () => { try { return activeTab === 'finanzas'; } catch { return false; } };
  if (globalThis.crypto?.getRandomValues && typeof globalThis.fetch === 'function') setTimeout(() => autoPair().catch(() => { pairState = ''; }), 800);

  globalThis.SebasFinanzasUI = {
    screen, render, load,
    link() {
      const v = (document.getElementById('fz-key')?.value || '').trim();
      if (v.length < 20) { S.error = 'Esa clave parece incompleta.'; return render(); }
      put(K.key, v); S.error = ''; load(true);
    },
    async code() {
      const c = (document.getElementById('fz-code')?.value || '').replace(/\D/g, '');
      if (c.length !== 6) { S.error = 'El código tiene 6 cifras.'; return render(); }
      try {
        const r = await fetch(get(K.url, DEFAULT_URL) + '/api/emparejar/usar', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({code: c}), cache: 'no-store'});
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.key) { S.error = d.error || 'No se pudo activar. Pide un código nuevo.'; return render(); }
        linked(d.key);
      } catch { S.error = 'Sin conexión. Inténtalo otra vez.'; render(); }
    },
    // Deslizar hacia abajo: pide al Mac que consulte Wise y espera hasta 2 min a que lleguen datos nuevos.
    async pull(say = () => {}) {
      const key = get(K.key, ''); if (!key) return 'Finanzas sin activar';
      if (!S.data?.generated) await load(true);
      const base = get(K.url, DEFAULT_URL), before = S.data?.generated || '';
      try {
        const r = await fetch(base + '/api/finanzas/actualizar', {method: 'POST', headers: {Authorization: 'Bearer ' + key}, cache: 'no-store'});
        if (!r.ok) throw Error();
      } catch { await load(true); return 'Sin conexión con tu Mac'; }
      say('Pidiendo tus movimientos a Wise…');
      for (let i = 0; i < 24; i++) {
        await new Promise(res => setTimeout(res, 5000));
        await load(true);
        if ((S.data?.generated || '') !== before) return '✓ Actualizado con Wise';
        if (i === 12) say('Tu Mac está consultando Wise…');
      }
      return 'Tu Mac no ha respondido. ¿Está encendido?';
    },
    async pasteLink() {
      let v = '';
      try { v = ((await globalThis.navigator?.clipboard?.readText?.()) || '').trim(); } catch (e) { v = ''; }
      if (v.length < 20 || /\s/.test(v)) { S.error = 'No encuentro la clave en el portapapeles. Pídele a Claude que la copie otra vez y pégala abajo.'; return render(); }
      put(K.key, v); S.error = ''; load(true);
    },
    unlink() { if (!confirmUnlink()) return; localStorage.removeItem(K.key); localStorage.removeItem(K.cache); S.data = null; render(); },
    reload() { load(true); for (const f of get(K.fix, []).filter(x => !x.sent)) sendFix(f); },
    month(m) { S.ui.month = m; S.ui.cat = ''; S.ui.more = 0; saveUi(); render(); },
    scope(s) { S.ui.scope = s; S.ui.cat = ''; S.ui.more = 0; saveUi(); render(); },
    tab(t) { S.ui.tab = t; S.ui.editing = ''; S.ui.peek = ''; S.ui.back = null; saveUi(); render(); },
    kind(k) { S.ui.kind = k; S.ui.more = 0; render(); },
    more() { S.ui.more = (S.ui.more || 30) + 30; render(); },
    cat(c) { S.ui.cat = S.ui.cat === c ? '' : c; render(); },
    filter(c) { S.ui.back = S.ui.tab !== 'mov' ? {tab: S.ui.tab, y: globalThis.scrollY || 0} : S.ui.back; S.ui.cat = c; S.ui.tab = 'mov'; S.ui.kind = ''; S.ui.more = 0; render(); },
    peek(k) { S.ui.peek = S.ui.peek === k ? '' : k; S.ui.peekMore = 0; S.ui.editing = ''; render(); },
    peekMore() { S.ui.peekMore = (S.ui.peekMore || 30) + 30; render(); },
    back() { const b = S.ui.back; S.ui.back = null; S.ui.cat = ''; S.ui.q = ''; S.ui.kind = ''; S.ui.tab = b?.tab || 'ana'; render(); globalThis.scrollTo?.(0, b?.y || 0); },
    searchFor(q) { S.ui.back = S.ui.tab !== 'mov' ? {tab: S.ui.tab, y: globalThis.scrollY || 0} : S.ui.back; S.ui.q = q; S.ui.tab = 'mov'; S.ui.cat = ''; S.ui.kind = ''; S.ui.open = null; S.ui.more = 0; render(); },
    whatIs(i) { S.ui.what = i; S.ui.sentWhat = ''; render(); },
    tabNext() { S.ui.sentWhat = ''; },
    async askFix(remove) {
      const x = S.ui.upList?.[S.ui.what]; if (!x) return;
      const texto = (document.getElementById('fz-why')?.value || '').trim().slice(0, 500);
      const rawAmt = (document.getElementById('fz-e-amt')?.value || '').replace(',', '.'), newDate = document.getElementById('fz-e-date')?.value || '';
      const amt = rawAmt === '' ? null : Math.abs(Number(rawAmt));
      const sign = x.habitual ? -1 : x.amount ? Math.sign(x.amount) : (x.key.startsWith('conf:') ? 1 : -1);
      const cur = x.habitual ? -x.mes : x.amount;
      const changed = (amt != null && amt >= 0 && Math.abs(amt * sign - cur) > .004) || (!!newDate && newDate !== x.date);
      if (!remove && !texto && !changed) { S.ui.what = null; render(); return; }
      if (!remove && changed) { const ed = get(K.edits, {}); ed[x.key] = {amount: amt != null ? amt * sign : null, date: newDate || null, until: x.habitual ? '9999-12-31' : addDays(newDate || x.date, 40)}; put(K.edits, ed); }
      if (remove && x.key) put(K.nopago, [...new Set([...get(K.nopago, []), x.key])]);
      const ok = await sendAsk({tipo: remove ? 'descartar' : 'corregir', who: x.who, key: x.key || '', amount: x.amount, date: x.date, importe: changed && amt != null ? amt * sign : null, fecha: changed ? newDate || null : null, texto});
      S.ui.what = null;
      S.ui.sentWhat = (remove ? 'Quitado. ' : changed ? 'Guardado. ' : '') + (ok ? (texto ? 'Tu nota le llega a Claude.' : 'Se guarda también en tu Mac.') : 'Sin conexión: se ha guardado solo en este móvil.');
      render();
    },
    addNext(k) { S.ui.adding = k; render(); document.getElementById('fz-n-who')?.focus(); },
    saveNext(kind) {
      const v = id => (document.getElementById(id)?.value || '').trim();
      const who = v('fz-n-who').slice(0, 60), amt = Math.abs(Number(v('fz-n-eur').replace(',', '.'))), date = v('fz-n-date');
      if (!who || !(amt > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      put(K.manual, [...get(K.manual, []), {id: 'm' + Date.now(), who, amount: kind === 'in' ? amt : -amt, date, note: v('fz-n-note').slice(0, 80)}]);
      S.ui.adding = ''; render();
    },
    delNext(id) { put(K.manual, get(K.manual, []).filter(x => x.id !== id)); render(); },
    editBudget(c) { S.ui.editing = S.ui.editing === c ? '' : c; render(); document.getElementById('fz-blimit')?.focus(); },
    saveBudget(c, reset) { const b = budgets(), v = Number(document.getElementById('fz-blimit')?.value); if (reset || !(v > 0)) delete b[c]; else b[c] = Math.round(v); put(K.budget, b); S.ui.editing = ''; render(); },
    search(q) { S.ui.q = q; clearTimeout(this._t); this._t = setTimeout(() => { render(); const i = document.querySelector('.fz-search'); if (i) { i.focus(); i.setSelectionRange(q.length, q.length); } }, 250); },
    open(id) { S.ui.open = id; render(); },
    close() { S.ui.open = null; render(); },
    learn(v) { S.ui.learn = v; saveUi(); },
    set(id, cat) {
      const r = rows().find(x => x.id === id);
      if (!r) return;
      const fix = {row: {id: r.id, key: r.key, amount: r.amount, eur: r.eur}, cat, learn: S.ui.learn, at: Date.now()};
      put(K.fix, [...get(K.fix, []), fix]);
      S.ui.open = null; render(); sendFix(fix);
    },
  };
  function confirmUnlink() { return globalThis.confirm ? globalThis.confirm('¿Quitar la clave de finanzas de este dispositivo?') : true; }

  // Se engancha a la navegación de SEBAS OS como las demás capas.
  if (typeof view === 'function') {
    const prevView = view;
    view = function (tab, force = false) {
      prevView(tab, force);
      if (tab !== 'finanzas') return;
      const title = document.querySelector('header h1');
      if (title) title.textContent = 'Tu dinero';
      render(); load(false);
    };
  }
})();
