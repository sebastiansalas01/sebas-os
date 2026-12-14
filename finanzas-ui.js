// SEBAS OS · pantalla de Finanzas (estilo Fintonic).
// Lee el libro ya categorizado del servicio privado (Cloudflare) con la clave del móvil,
// lo guarda en este dispositivo para verlo sin red y manda las recategorizaciones al Mac.
(function () {
  'use strict';
  const F = globalThis.SebasFinanzas;
  const K = {key: 'sebasFinanzasKeyV1', url: 'sebasFinanzasUrlV1', cache: 'sebasFinanzasCacheV1', ui: 'sebasFinanzasUiV1', fix: 'sebasFinanzasFixV1'};
  const DEFAULT_URL = 'https://sebas-os-finanzas.inessevilla.workers.dev';
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const eur = (n, sign = false) => (sign && n > 0 ? '+' : '') + (n < 0 ? '−' : '') + Math.abs(n || 0).toLocaleString('es-ES', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' €';
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const monthName = m => m ? MESES[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4) : 'Todo';
  const dayName = d => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', {weekday: 'short', day: 'numeric', month: 'short'});

  const S = {data: get(K.cache, null), loading: false, error: '', ui: Object.assign({month: '', scope: 'todo', cat: '', open: null, learn: true, q: ''}, get(K.ui, {}))};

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

  function saveUi() { put(K.ui, {month: S.ui.month, scope: S.ui.scope, learn: S.ui.learn}); }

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

  function screen() {
    if (!get(K.key, '')) return linkScreen();
    const all = rows();
    if (!all.length) return `<section class="card"><span class="eyebrow">FINANZAS</span><h2>${S.loading ? 'Cargando…' : 'Sin movimientos todavía'}</h2>${S.error ? `<p class="fz-err">${esc(S.error)}</p>` : ''}<div class="actions"><button onclick="SebasFinanzasUI.reload()">Reintentar</button><button onclick="SebasFinanzasUI.unlink()">Desvincular</button></div></section>`;
    const months = F.months(all);
    if (!S.ui.month || (S.ui.month !== 'todo' && !months.includes(S.ui.month))) S.ui.month = months[0];
    const m = S.ui.month === 'todo' ? '' : S.ui.month;
    const scope = S.ui.scope;
    const scoped = all.filter(r => scope === 'todo' || r.group === scope || (scope === 'klimb' && r.cat === 'ingresos.klimb') || (scope === 'personal' && r.group === 'ingresos' && r.cat !== 'ingresos.klimb'));
    const s = F.summary(scoped, m);
    const spendCats = s.cats.filter(c => c.total < 0);
    const incomeCats = s.cats.filter(c => c.total > 0).sort((a, b) => b.total - a.total);
    const mi = months.indexOf(m);
    const prev = months[mi + 1], next = mi > 0 ? months[mi - 1] : '';
    const prevSum = prev ? F.summary(scoped, prev) : null;
    const delta = prevSum && prevSum.spend ? Math.round((s.spend - prevSum.spend) / prevSum.spend * 100) : null;
    const allGroups = F.summary(all, m).groups;

    let list = scoped.filter(r => (!m || r.date.startsWith(m)));
    if (S.ui.cat) list = list.filter(r => r.cat === S.ui.cat);
    if (S.ui.q) { const q = S.ui.q.toLowerCase(); list = list.filter(r => r.merchant.toLowerCase().includes(q)); }
    const byDay = {};
    for (const r of list.slice(0, 400)) (byDay[r.date] ||= []).push(r);

    const updated = S.data?.generated ? new Date(S.data.generated).toLocaleString('es-ES', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : '—';
    return `<div class="fz">
      <div class="fz-top">
        <button class="fz-arrow" ${prev ? `onclick="SebasFinanzasUI.month('${prev}')"` : 'disabled'} aria-label="Mes anterior">‹</button>
        <button class="fz-month" onclick="SebasFinanzasUI.month('${m ? 'todo' : months[0]}')">${monthName(m)}</button>
        <button class="fz-arrow" ${next ? `onclick="SebasFinanzasUI.month('${next}')"` : 'disabled'} aria-label="Mes siguiente">›</button>
      </div>
      <div class="fz-seg" role="tablist">${[['todo', 'Todo'], ['personal', 'Personal'], ['klimb', 'KLIMB']].map(([k, n]) => `<button role="tab" aria-selected="${scope === k}" onclick="SebasFinanzasUI.scope('${k}')">${n}</button>`).join('')}</div>

      <section class="card fz-hero">
        <span class="eyebrow">${scope === 'klimb' ? 'RESULTADO KLIMB' : 'TE QUEDA ESTE MES'}</span>
        <div class="fz-net ${s.net < 0 ? 'neg' : 'pos'}">${eur(s.net, true)}</div>
        <div class="fz-io">
          <div><small>Entra</small><b class="pos">${eur(s.income)}</b></div>
          <div><small>Sale</small><b class="neg">${eur(-s.spend)}</b></div>
        </div>
        ${delta != null ? `<p class="fz-delta">${delta > 0 ? '▲' : '▼'} Gastas un ${Math.abs(delta)} % ${delta > 0 ? 'más' : 'menos'} que en ${MESES[Number(prev.slice(5, 7)) - 1]}</p>` : ''}
        ${scope === 'todo' ? `<div class="fz-split"><span style="--c:${F.GROUPS.personal.color}">Personal ${eur(allGroups.personal || 0)}</span><span style="--c:${F.GROUPS.klimb.color}">KLIMB ${eur(allGroups.klimb || 0)}</span></div>` : ''}
      </section>

      <section class="card fz-cats">
        <div class="fz-head"><h2>¿En qué se va?</h2>${S.ui.cat ? `<button class="fz-chip on" onclick="SebasFinanzasUI.cat('')">${esc(F.BY_ID[S.ui.cat]?.name)} ✕</button>` : ''}</div>
        <div class="fz-chart">${donut(spendCats, s.spend)}
          <div class="fz-catlist">${spendCats.map((c, i) => `<button class="fz-cat ${S.ui.cat === c.cat ? 'on' : ''}" onclick="SebasFinanzasUI.cat('${c.cat}')">
            <span class="fz-dot" style="background:${PALETTE[i % PALETTE.length]}"></span><span class="fz-ico">${c.icon}</span>
            <span class="fz-cn">${esc(c.name)}<small>${c.n} mov. · ${s.spend ? Math.round(-c.total / s.spend * 100) : 0} %</small></span>
            <b>${eur(c.total)}</b></button>`).join('') || '<p class="muted">Sin gastos en este periodo.</p>'}</div>
        </div>
      </section>

      ${incomeCats.length ? `<section class="card fz-cats"><h2>De dónde entra</h2><div class="fz-catlist">${incomeCats.map(c => `<button class="fz-cat ${S.ui.cat === c.cat ? 'on' : ''}" onclick="SebasFinanzasUI.cat('${c.cat}')"><span class="fz-ico">${c.icon}</span><span class="fz-cn">${esc(c.name)}<small>${c.n} mov.</small></span><b class="pos">${eur(c.total, true)}</b></button>`).join('')}</div></section>` : ''}

      <section class="card fz-moves">
        <div class="fz-head"><h2>Movimientos</h2><input class="fz-search" type="search" placeholder="Buscar comercio" value="${esc(S.ui.q)}" oninput="SebasFinanzasUI.search(this.value)" aria-label="Buscar comercio"></div>
        ${Object.entries(byDay).map(([d, rs]) => `<div class="fz-day">${dayName(d)}</div>` + rs.map(r => `<button class="fz-mov" onclick="SebasFinanzasUI.open('${esc(r.id)}')">
          <span class="fz-ico">${F.BY_ID[r.cat].icon}</span>
          <span class="fz-mn">${esc(r.merchant)}<small>${esc(F.BY_ID[r.cat].name)}${r.group === 'klimb' ? ' · KLIMB' : ''}${r.source === 'sin regla' ? ' · ¿revisar?' : ''}${r.pending ? ' · pendiente' : ''}</small></span>
          <span class="fz-amt ${r.amount >= 0 ? 'pos' : ''}">${eur(r.eur ?? r.amount, true)}${r.currency !== 'EUR' ? `<small>${r.amount.toLocaleString('es-ES')} ${r.currency}</small>` : ''}</span></button>`).join('')).join('') || '<p class="muted">Nada que mostrar.</p>'}
      </section>

      <p class="fz-foot muted">Wise · solo lectura · categorizado el ${updated}${S.loading ? ' · actualizando…' : ''}${S.error ? ' · ' + esc(S.error) : ''}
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
    month(m) { S.ui.month = m; S.ui.cat = ''; saveUi(); render(); },
    scope(s) { S.ui.scope = s; S.ui.cat = ''; saveUi(); render(); },
    cat(c) { S.ui.cat = S.ui.cat === c ? '' : c; render(); document.querySelector('.fz-moves')?.scrollIntoView({behavior: 'smooth', block: 'start'}); },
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
