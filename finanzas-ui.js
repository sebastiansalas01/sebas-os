// SEBAS OS · pantalla de Finanzas (estilo Fintonic).
// Lee el libro ya categorizado del servicio privado (Cloudflare) con la clave del móvil,
// lo guarda en este dispositivo para verlo sin red y manda las recategorizaciones al Mac.
(function () {
  'use strict';
  const F = globalThis.SebasFinanzas;
  const K = {key: 'sebasFinanzasKeyV1', url: 'sebasFinanzasUrlV1', cache: 'sebasFinanzasCacheV1', ui: 'sebasFinanzasUiV1', fix: 'sebasFinanzasFixV1', budget: 'sebasFinanzasBudgetV1', manual: 'sebasFinanzasProximosV1', nopago: 'sebasFinanzasNoPagoV1'};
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
      <p class="muted">Solo se hace una vez en cada dispositivo. Tu clave ya está copiada: toca <b>Pegar y activar</b>.</p>
      <div class="actions"><button class="primary" onclick="SebasFinanzasUI.pasteLink()">Pegar y activar</button></div>
      <p class="muted fz-small">¿No funciona? Pídele a Claude que te copie la clave otra vez y pégala abajo a mano.</p>
      <input id="fz-key" type="password" autocomplete="off" placeholder="Pega la clave" aria-label="Clave de finanzas">
      <div class="actions"><button onclick="SebasFinanzasUI.link()">Activar</button></div>
      ${S.error ? `<p class="fz-err">${esc(S.error)}</p>` : ''}</section>`;
  }

  // Color estable por categoría (círculos de icono, como Fintonic).
  const catColor = id => { const i = F.CATEGORIES.findIndex(c => c.id === id); return PALETTE[(i < 0 ? 0 : i) % PALETTE.length]; };
  const ico = cat => `<span class="fz-ico" style="--c:${catColor(cat)}">${F.BY_ID[cat]?.icon || '•'}</span>`;
  const monthsBack = (m, n) => { const out = []; let [y, mo] = m.split('-').map(Number); for (let i = 0; i < n; i++) { mo--; if (!mo) { mo = 12; y--; } out.push(y + '-' + String(mo).padStart(2, '0')); } return out; };
  const curMonth = () => new Date().toISOString().slice(0, 7);
  const budgets = () => get(K.budget, {});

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
  function averages(scoped, m) {
    const prev = monthsBack(m || curMonth(), 3), out = {};
    for (const pm of prev) for (const c of F.summary(scoped, pm).cats) if (c.total < 0) out[c.cat] = (out[c.cat] || 0) - c.total / 3;
    return out;
  }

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
  function upcoming(scoped) {
    const since = addDays(todayStr(), -150), groups = {};
    const noPago = new Set([...get(K.nopago, []), ...(S.data?.descartados || [])]);
    for (const r of scoped) {
      if (r.eur == null || r.date < since || r.parent || r.group === 'interno' || r.merchant === 'Comisión Wise' || r.cat === 'personal.banco') continue;
      (groups[(r.eur > 0 ? 'in|' : 'out|') + r.key] ||= []).push(r);
    }
    const out = [];
    for (const list of Object.values(groups)) {
      const r0 = list[0], income = r0.eur > 0;
      const fixedCat = ['personal.suscripciones', 'klimb.suscripciones', 'klimb.ia', 'klimb.mentoria', 'personal.formacion', 'personal.hogar'].includes(r0.cat);
      // Solo lo que de verdad se repite: suscripciones, cuotas e ingresos. Las transferencias a personas no se proyectan.
      if (income ? !r0.cat.startsWith('ingresos.') || ['ingresos.reembolsos', 'ingresos.otros', 'ingresos.transferencias'].includes(r0.cat) : !fixedCat) continue;
      if (noPago.has(r0.key)) continue;
      if (list.length < (income || fixedCat ? 2 : 3)) continue;
      const vals = list.map(r => Math.abs(r.eur)), mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      if (!income && !fixedCat && Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length) / mean > .35) continue;
      const dates = [...new Set(list.map(r => r.date))].sort();
      if (dates.length < 2) continue;
      const gaps = dates.slice(1).map((d, i) => (Date.parse(d) - Date.parse(dates[i])) / 864e5).sort((a, b) => a - b);
      const gap = gaps[Math.floor(gaps.length / 2)];
      if (gap < 6 || gap > 40) continue;
      const last = list.reduce((a, b) => a.date > b.date ? a : b);
      const recent = list.filter(r => r.date >= addDays(last.date, -gap * 2 - 3));
      const amount = recent.reduce((n, r) => n + r.eur, 0) / Math.max(1, new Set(recent.map(r => r.date)).size);
      if (last.date < addDays(todayStr(), -(gap * 2 + 7))) continue; // dejó de repetirse
      if (!income && scoped.some(r => r.key === r0.key && r.eur > 0 && r.date >= last.date)) continue; // te lo devolvieron: cancelado
      let next = addDays(last.date, Math.round(gap));
      while (next < addDays(todayStr(), -3)) next = addDays(next, Math.round(gap));
      if (next > addDays(todayStr(), 35)) continue;
      out.push({who: last.merchant, key: last.key, cat: last.cat, amount: Math.round(amount * 100) / 100, date: next, every: Math.round(gap), auto: true,
        hist: list.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map(r => ({date: r.date, eur: r.eur}))});
    }
    // Lo confirmado (por email, contrato…) manda sobre la estimación del mismo pagador.
    const fixed = (S.data?.proximos || []).filter(x => x.date >= addDays(todayStr(), -3));
    const hide = fixed.map(x => String(x.match || '').toUpperCase()).filter(Boolean);
    for (let i = out.length - 1; i >= 0; i--) if (hide.some(h => out[i].who.toUpperCase().includes(h))) out.splice(i, 1);
    for (const x of fixed) out.push({who: x.who, key: 'conf:' + x.who, amount: Number(x.amount), date: x.date, note: x.note || '', fuente: x.fuente || '', auto: false, confirmed: true, id: ''});
    for (const x of get(K.manual, [])) if (x.date >= addDays(todayStr(), -7)) out.push({...x, auto: false});
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }

  function nextTab(scoped) {
    const list = upcoming(scoped), ins = list.filter(x => x.amount > 0), outs = list.filter(x => x.amount < 0);
    const sum = l => l.reduce((n, x) => n + x.amount, 0);
    S.ui.upList = list;
    const row = (x, i) => `<div class="fz-up ${x.amount > 0 ? 'in' : ''}" role="button" tabindex="0" onclick="if(!event.target.closest('.fz-x'))SebasFinanzasUI.whatIs(${list.indexOf(x)})">${x.auto ? ico(x.cat) : `<span class="fz-ico" style="--c:#e6a23b">${x.amount > 0 ? '💶' : '🧾'}</span>`}
      <span class="fz-cn"><b>${esc(x.who)}</b><small>${dayName(x.date)}${x.auto ? ` · cada ~${x.every} días · estimado` : x.confirmed ? ' · confirmado' : ' · añadido por ti'}${x.note ? ' · ' + esc(x.note) : ''}</small></span>
      <b class="${x.amount > 0 ? 'pos' : ''}">${eur(x.amount, true)}</b><span class="fz-more">›</span>${x.auto || x.confirmed ? '' : `<button class="fz-x" onclick="SebasFinanzasUI.delNext('${esc(x.id)}')" aria-label="Quitar">✕</button>`}</div>`;
    return `<section class="card fz-next">
        <div class="fz-io fz-io-light"><div><small>Te van a entrar</small><b class="pos">${eur(sum(ins), true)}</b></div><div><small>Vas a pagar</small><b>${eur(sum(outs))}</b></div></div>
        <p class="muted fz-small">Próximos 35 días. Lo estimado sale de tus pagos que se repiten; lo que añades tú se queda hasta que llegue.</p>
      </section>
      <section class="card fz-cats"><div class="fz-head"><h2>Por cobrar</h2><button class="fz-chip on" onclick="SebasFinanzasUI.addNext('in')">+ Me tienen que pagar</button></div>
        ${S.ui.adding === 'in' ? addForm('in') : ''}${ins.map(row).join('') || '<p class="muted">Nada pendiente de cobro.</p>'}</section>
      ${S.ui.what != null && list[S.ui.what] ? whatSheet(list[S.ui.what]) : S.ui.sentWhat ? `<p class="fz-ok">✓ ${esc(S.ui.sentWhat)}</p>` : ''}
      <section class="card fz-cats"><div class="fz-head"><h2>Por pagar</h2><button class="fz-chip" onclick="SebasFinanzasUI.addNext('out')">+ Añadir pago</button></div>
        ${S.ui.adding === 'out' ? addForm('out') : ''}${outs.map(row).join('') || '<p class="muted">Sin pagos previstos.</p>'}</section>`;
  }
  // Al tocar un próximo pago: qué es, de dónde sale la cifra y cómo pedir que se corrija.
  function whatSheet(x) {
    const why = x.auto
      ? `<p>Lo he <b>estimado</b> porque ${x.amount > 0 ? 'recibes' : 'pagas'} a <b>${esc(x.who)}</b> cada ~${x.every} días (${esc(catName(x.cat))}). No es una factura ni un aviso: es una suposición por el patrón de tus movimientos.</p>
         <div class="fz-hist"><small>Últimos movimientos en los que me baso</small>${x.hist.map(h => `<div><span>${dayName(h.date)}</span><b>${eur(h.eur, true)}</b></div>`).join('')}</div>`
      : x.confirmed ? `<p><b>Confirmado</b>${x.fuente ? ' por ' + esc(x.fuente) : ''}.</p>${x.note ? `<p class="muted">${esc(x.note)}</p>` : ''}`
      : `<p>Lo <b>añadiste tú</b> a mano.</p>${x.note ? `<p class="muted">${esc(x.note)}</p>` : ''}`;
    return `<div class="fz-sheet-bg" onclick="SebasFinanzasUI.whatIs(null)"></div>
    <div class="fz-sheet" role="dialog" aria-modal="true" aria-label="Qué es este pago">
      <div class="fz-sheet-h"><div><small>${x.amount > 0 ? 'POR COBRAR' : 'POR PAGAR'} · ${dayName(x.date)}</small><h3>${esc(x.who)}</h3></div><b class="${x.amount > 0 ? 'pos' : ''}">${eur(x.amount, true)}</b></div>
      ${why}
      ${S.ui.sentWhat ? `<p class="fz-ok">✓ ${esc(S.ui.sentWhat)}</p>` : `
      <div class="fz-fixbox"><textarea id="fz-why" rows="3" placeholder="¿Qué está mal? Ej.: «esto no es un pago, fue un préstamo puntual» o «son 50 €, no 95»"></textarea>
        <button class="primary" onclick="SebasFinanzasUI.askFix(false)">Pedir corrección</button>
        ${x.auto ? '<button onclick="SebasFinanzasUI.askFix(true)">No es un pago que se repita · quitar</button>' : ''}</div>`}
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

  function movesTab(all, scoped, m) {
    let list = fold(scoped.filter(r => r.date.startsWith(m)), all);
    const review = list.filter(r => r.source === 'sin regla' || r.cat.endsWith('.otros')).length;
    if (S.ui.kind === 'out') list = list.filter(r => r.amount < 0);
    if (S.ui.kind === 'in') list = list.filter(r => r.amount > 0);
    if (S.ui.kind === 'rev') list = list.filter(r => r.source === 'sin regla' || r.cat.endsWith('.otros'));
    if (S.ui.cat) list = list.filter(r => r.cat === S.ui.cat);
    if (S.ui.q) { const q = S.ui.q.toLowerCase(); list = list.filter(r => r.merchant.toLowerCase().includes(q) || (F.BY_ID[r.cat]?.name || '').toLowerCase().includes(q)); }
    const shown = list.slice(0, S.ui.more || 120);
    const byDay = {};
    for (const r of shown) (byDay[r.date] ||= []).push(r);
    const chip = (k, n) => `<button class="fz-chip ${S.ui.kind === k ? 'on' : ''}" onclick="SebasFinanzasUI.kind('${k}')">${n}</button>`;
    return `<section class="card fz-moves">
      <input class="fz-search" type="search" placeholder="Buscar comercio o categoría" value="${esc(S.ui.q)}" oninput="SebasFinanzasUI.search(this.value)" aria-label="Buscar">
      <div class="fz-chips">${chip('', 'Todos')}${chip('out', 'Gastos')}${chip('in', 'Ingresos')}${review ? chip('rev', '¿Revisar? ' + review) : ''}${S.ui.cat ? `<button class="fz-chip on" onclick="SebasFinanzasUI.cat('')">${esc(F.BY_ID[S.ui.cat]?.name)} ✕</button>` : ''}</div>
      ${Object.entries(byDay).map(([d, rs]) => `<div class="fz-day"><span>${dayName(d)}</span><span>${eur(rs.reduce((n, r) => n + (r.eur || 0) + (r.fee || 0), 0), true)}</span></div>` + rs.map(r => `<div class="fz-mov" role="button" tabindex="0" onclick="SebasFinanzasUI.open('${esc(r.id)}')">
        ${ico(r.cat)}
        <span class="fz-mn"><b>${esc(r.merchant)}</b><button class="fz-catchip" onclick="event.stopPropagation();SebasFinanzasUI.open('${esc(r.id)}')">${esc(F.BY_ID[r.cat].name)}${r.group === 'klimb' ? ' · KLIMB' : ''} ▾</button>${r.pending ? '<small>pendiente</small>' : ''}</span>
        <span class="fz-amt ${r.amount >= 0 ? 'pos' : ''}">${eur(r.eur ?? r.amount, true)}${r.currency !== 'EUR' ? `<small>${r.amount.toLocaleString('es-ES')} ${r.currency}</small>` : ''}${r.fee ? `<small>comisión ${eur(r.fee)}</small>` : ''}</span></div>`).join('')).join('') || '<p class="muted">Nada que mostrar.</p>'}
      ${list.length > shown.length ? `<button class="fz-more" onclick="SebasFinanzasUI.more()">Ver ${Math.min(120, list.length - shown.length)} más</button>` : ''}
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
    return `<section class="card fz-cats">
        <h2>¿En qué se va?</h2><p class="muted fz-small">▲▼ comparado con tu media de los 3 meses anteriores</p>
        <div class="fz-chart">${donut(spendCats, s.spend)}
          <div class="fz-catlist">${spendCats.map((c, i) => { const a = avg[c.cat], d = a ? Math.round((-c.total - a) / a * 100) : null; return `<button class="fz-cat" onclick="SebasFinanzasUI.filter('${c.cat}')">
            <span class="fz-dot" style="background:${PALETTE[i % PALETTE.length]}"></span>${ico(c.cat)}
            <span class="fz-cn">${esc(c.name)}<small>${c.n} mov. · ${s.spend ? Math.round(-c.total / s.spend * 100) : 0} %${d != null && Math.abs(d) >= 10 ? ` · <i class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)} %</i>` : ''}</small></span>
            <b>${eur(c.total)}</b></button>`; }).join('') || '<p class="muted">Sin gastos en este periodo.</p>'}</div>
        </div>
      </section>
      <section class="card fz-trend"><h2>Últimos 6 meses</h2>
        <div class="fz-bars">${trend.map(t => `<button class="fz-barcol ${t.m === m ? 'on' : ''}" onclick="SebasFinanzasUI.month('${t.m}')" aria-label="${monthName(t.m)}"><span class="fz-barpair"><i class="in" style="height:${(t.income / top * 100).toFixed(1)}%"></i><i class="out" style="height:${(t.spend / top * 100).toFixed(1)}%"></i></span><small>${MESES[+t.m.slice(5, 7) - 1].slice(0, 3)}</small></button>`).join('')}</div>
        <div class="fz-legend"><span class="in">Ingresos</span><span class="out">Gastos</span></div>
      </section>
      ${merchants.length ? `<section class="card fz-cats"><h2>Dónde más gastas</h2><div class="fz-catlist">${merchants.map(x => `<button class="fz-cat" onclick="SebasFinanzasUI.searchFor('${esc(x.merchant).replace(/'/g, '&#39;')}')">${ico(x.cat)}<span class="fz-cn">${esc(x.merchant)}<small>${x.n} pagos · ${esc(F.BY_ID[x.cat]?.name)}</small></span><b>${eur(x.total)}</b></button>`).join('')}</div></section>` : ''}
      ${incomeCats.length ? `<section class="card fz-cats"><h2>De dónde entra</h2><div class="fz-catlist">${incomeCats.map(c => `<button class="fz-cat" onclick="SebasFinanzasUI.filter('${c.cat}')">${ico(c.cat)}<span class="fz-cn">${esc(c.name)}<small>${c.n} mov.</small></span><b class="pos">${eur(c.total, true)}</b></button>`).join('')}</div></section>` : ''}`;
  }

  function budgetTab(all, scoped, m) {
    const s = F.summary(scoped, m), avg = averages(scoped, m), own = budgets();
    const spent = Object.fromEntries(s.cats.filter(c => c.total < 0).map(c => [c.cat, -c.total]));
    const cats = F.CATEGORIES.filter(c => (c.group === 'personal' || c.group === 'klimb') && (S.ui.scope === 'todo' || c.group === S.ui.scope) && (own[c.id] || avg[c.id] > 1 || spent[c.id]));
    const rowsB = cats.map(c => ({c, spent: spent[c.id] || 0, limit: own[c.id] || Math.ceil((avg[c.id] || 0) / 10) * 10, mine: !!own[c.id]})).filter(x => x.limit > 0 || x.spent > 0).sort((a, b) => b.spent / (b.limit || 1) - a.spent / (a.limit || 1));
    const totLimit = rowsB.reduce((n, x) => n + x.limit, 0), totSpent = rowsB.reduce((n, x) => n + x.spent, 0);
    const rec = recurring(scoped);
    const bar = (sp, lim) => { const p = lim ? sp / lim : 1; return `<div class="fz-prog ${p > 1 ? 'over' : p > .8 ? 'warn' : ''}"><i style="width:${Math.min(100, p * 100).toFixed(1)}%"></i></div>`; };
    return `<section class="card fz-budget">
        <div class="fz-head"><h2>Presupuesto del mes</h2></div>
        <p class="muted fz-small">Por defecto, tu media de los 3 meses anteriores. Toca una categoría para fijar tu límite.</p>
        <div class="fz-btotal"><b>${eur(totSpent)}</b><span>de ${eur(totLimit)}</span></div>${bar(totSpent, totLimit)}
        ${rowsB.map(x => `<div class="fz-brow">
          <button class="fz-bhead" onclick="SebasFinanzasUI.editBudget('${x.c.id}')">${ico(x.c.id)}<span class="fz-cn">${esc(x.c.name)}<small>${x.c.group === 'klimb' ? 'KLIMB · ' : ''}${x.mine ? 'tu límite' : 'tu media'}</small></span><b>${eur(x.spent).replace(',00', '')} <small>/ ${eur(x.limit).replace(',00', '')}</small></b></button>
          ${bar(x.spent, x.limit)}
          ${S.ui.editing === x.c.id ? `<div class="fz-bedit"><input id="fz-blimit" type="number" inputmode="decimal" min="0" step="10" value="${x.limit}" aria-label="Límite en euros"><button class="primary" onclick="SebasFinanzasUI.saveBudget('${x.c.id}')">Guardar</button>${x.mine ? `<button onclick="SebasFinanzasUI.saveBudget('${x.c.id}',true)">Usar media</button>` : ''}</div>` : ''}
        </div>`).join('') || '<p class="muted">Aún no hay gastos para calcular presupuestos.</p>'}
      </section>
      <section class="card fz-cats"><h2>Pagos fijos y suscripciones</h2>
        ${rec.length ? `<p class="muted fz-small">Se repiten casi todos los meses: unos ${eur(rec.reduce((n, x) => n + x.avg, 0)).replace(',00', '')} al mes · ${eur(rec.reduce((n, x) => n + x.avg, 0) * 12).replace(',00', '')} al año.</p>
        <div class="fz-catlist">${rec.map(x => `<button class="fz-cat" onclick="SebasFinanzasUI.searchFor('${esc(x.merchant).replace(/'/g, '&#39;')}')">${ico(x.cat)}<span class="fz-cn">${esc(x.merchant)}<small>${esc(F.BY_ID[x.cat]?.name)} · ${x.months.size} meses</small></span><b>${eur(-x.avg)}<small>/mes</small></b></button>`).join('')}</div>` : '<p class="muted">Todavía no hay pagos que se repitan cada mes.</p>'}
      </section>`;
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

  globalThis.SebasFinanzasUI = {
    screen, render, load,
    link() {
      const v = (document.getElementById('fz-key')?.value || '').trim();
      if (v.length < 20) { S.error = 'Esa clave parece incompleta.'; return render(); }
      put(K.key, v); S.error = ''; load(true);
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
    tab(t) { S.ui.tab = t; S.ui.editing = ''; saveUi(); render(); },
    kind(k) { S.ui.kind = k; S.ui.more = 0; render(); },
    more() { S.ui.more = (S.ui.more || 120) + 120; render(); },
    cat(c) { S.ui.cat = S.ui.cat === c ? '' : c; render(); },
    filter(c) { S.ui.cat = c; S.ui.tab = 'mov'; S.ui.kind = ''; S.ui.more = 0; render(); globalThis.scrollTo?.({top: 0, behavior: 'smooth'}); },
    searchFor(q) { S.ui.q = q; S.ui.tab = 'mov'; S.ui.cat = ''; S.ui.kind = ''; S.ui.open = null; S.ui.more = 0; render(); },
    whatIs(i) { S.ui.what = i; S.ui.sentWhat = ''; render(); },
    tabNext() { S.ui.sentWhat = ''; },
    async askFix(remove) {
      const x = S.ui.upList?.[S.ui.what]; if (!x) return;
      const texto = (document.getElementById('fz-why')?.value || '').trim().slice(0, 500);
      if (!remove && !texto) { document.getElementById('fz-why')?.focus(); return; }
      if (remove && x.key) put(K.nopago, [...new Set([...get(K.nopago, []), x.key])]);
      const ok = await sendAsk({tipo: remove ? 'descartar' : 'corregir', who: x.who, key: x.key || '', amount: x.amount, date: x.date, auto: !!x.auto, texto});
      if (remove) S.ui.what = null;
      S.ui.sentWhat = (remove ? 'Quitado de tus próximos pagos. ' : '') + (ok ? 'Le ha llegado a Claude: lo revisará en tu Mac.' : 'Sin conexión: guárdalo y vuelve a intentarlo.');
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
