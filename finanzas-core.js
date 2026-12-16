// SEBAS OS · Finanzas: categorías, reglas, aprendizaje y resúmenes.
// Se usa en el navegador (window.SebasFinanzas) y en Node (require) para categorizar en el Mac.
// Aquí solo hay reglas de comercios y empresas. Las reglas aprendidas (que pueden nombrar personas)
// viven fuera del repo, en ~/.config/sebas-os/finanzas/.
(function (root) {
  'use strict';

  // Grupos: ingresos, personal, klimb, interno. Lo interno (huchas, cambios de divisa) no cuenta en totales.
  // Pocas categorías, las que de verdad usas. Las antiguas se redirigen con ALIAS (no se pierde nada aprendido).
  const CATEGORIES = [
    {id: 'ingresos.trabajo', group: 'ingresos', name: 'Trabajo', icon: '💼'},
    {id: 'ingresos.klimb', group: 'ingresos', name: 'Ventas KLIMB', icon: '🛍️'},
    {id: 'ingresos.otros', group: 'ingresos', name: 'Otros ingresos', icon: '➕'},

    {id: 'klimb.anuncios', group: 'klimb', name: 'Anuncios', icon: '📣', klimb: 'Anuncios'},
    {id: 'klimb.suscripciones', group: 'klimb', name: 'Herramientas e IA', icon: '🧰', klimb: 'Herramientas y suscripciones'},
    {id: 'klimb.producto', group: 'klimb', name: 'Producto', icon: '📦', klimb: 'Producto'},
    {id: 'klimb.mentoria', group: 'klimb', name: 'Mentoría', icon: '🎓', klimb: 'Mentoría de Hugo'},
    {id: 'klimb.otros', group: 'klimb', name: 'Otros KLIMB', icon: '🧩', klimb: 'Otros'},

    {id: 'personal.super', group: 'personal', name: 'Supermercado', icon: '🛒'},
    {id: 'personal.restaurantes', group: 'personal', name: 'Comer fuera', icon: '🍽️'},
    {id: 'personal.transporte', group: 'personal', name: 'Transporte y viajes', icon: '🚕'},
    {id: 'personal.compras', group: 'personal', name: 'Compras', icon: '🛍️'},
    {id: 'personal.hogar', group: 'personal', name: 'Casa y facturas', icon: '🏠'},
    {id: 'personal.suscripciones', group: 'personal', name: 'Suscripciones', icon: '🔁'},
    {id: 'personal.formacion', group: 'personal', name: 'Formación', icon: '📚'},
    {id: 'personal.gimnasio', group: 'personal', name: 'Gimnasio', icon: '💪'},
    {id: 'personal.personas', group: 'personal', name: 'Pagos a personas', icon: '🤝'},
    {id: 'personal.otros', group: 'personal', name: 'Otros gastos', icon: '❔'},

    {id: 'interno.huchas', group: 'interno', name: 'Movimientos internos', icon: '🔄'},
  ];
  const ALIAS = {
    'ingresos.transferencias': 'ingresos.otros', 'ingresos.reembolsos': 'ingresos.otros',
    'klimb.ia': 'klimb.suscripciones', 'klimb.comisiones': 'klimb.otros',
    'personal.viajes': 'personal.transporte', 'personal.banco': 'personal.hogar', 'personal.deporte': 'personal.otros',
    'personal.ocio': 'personal.otros', 'personal.efectivo': 'personal.otros',
    'interno.cambio': 'interno.huchas', 'interno.inversion': 'interno.huchas',
  };
  const canon = c => ALIAS[c] || c;
  const BY_ID = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));
  const GROUPS = {
    ingresos: {name: 'Ingresos', color: '#249887'},
    personal: {name: 'Personal', color: '#176c7a'},
    klimb: {name: 'KLIMB', color: '#e6a23b'},
    interno: {name: 'Movimientos internos', color: '#748495'},
  };

  // Reglas de comercio: [patrón sobre el texto normalizado, categoría, sentido opcional 'in'|'out'].
  // El orden importa: gana la primera que encaja.
  const RULES = [
    // Internos de Wise
    ['\\bmoved [\\d.,]+ [a-z]{3} (to|from) ', 'interno.huchas'],
    ['\\bconverted [\\d.,]+ [a-z]{3} to ', 'interno.cambio'],
    ['wise charges for|accrual|checkout invoice', 'personal.banco'],
    ['cashback', 'ingresos.reembolsos', 'in'],
    ['investment|interest|stocks|fund', 'interno.inversion'],

    // KLIMB
    ['facebk|facebook|meta platforms|meta ads', 'klimb.anuncios', 'out'],
    ['tiktok ads|google ads|google \\*ads', 'klimb.anuncios', 'out'],
    ['hk huyou|win-win|winwin|huyou', 'klimb.producto', 'out'],
    ['evolink|evo global', 'klimb.ia', 'out'],
    ['apimart|huanzhi|antom', 'klimb.ia', 'out'],
    ['elevenlabs|higgsfield|runway|midjourney|kling|heygen|suno', 'klimb.ia', 'out'],
    ['shopify', 'klimb.suscripciones', 'out'],
    ['shopify', 'ingresos.klimb', 'in'],
    ['wetracked|resell|denote|judge\\.me|klaviyo|canva|cloudflare|godaddy|namecheap|whop', 'klimb.suscripciones', 'out'],
    ['anthropic|claude|openai|chatgpt|google workspace|google \\*gsuite', 'klimb.suscripciones', 'out'],
    ['hotmart|sequra-hotmart', 'klimb.mentoria', 'out'],
    ['stripe|paypal \\*fee', 'klimb.comisiones', 'out'],

    // Personal
    ['eroski|gronomarket|simi.?market|magazin lvov|silpo|blyzenko|blizenko|zabka|carrefour|auchan|novus|atb|biedronka|lidl|mercadona|dia |aldi|spar|fora |kramnytsya', 'personal.super', 'out'],
    ['espresso|kebab|bk\\d|burger king|churasko|jager|monkey|resto|restaur|kafe|cafe|coffee|kav|pizza|burger|sushi|bar |pub |tomatina|sisters|maison|komfi|mc ?donald|kfc|kruasan|pekarn|bulochk|bakery|panader|shokol|black honey|bistro|trattoria|amici|glovo|uber \\*eats|bolt food|wolt', 'personal.restaurantes', 'out'],
    ['bolt|uber|cabify|taxi|uklon|metro|transport|parking|shell|okko|wog|infobus|flixbus|renfe|ryanair bus|lvivavtodor|mpl services|cooltra|unicard|omio|lime|bird', 'personal.transporte', 'out'],
    ['kiwi\\.com|ryanair|wizz|vueling|iberia|booking|airbnb|hotel|hostel|lot |easyjet|blablacar', 'personal.viajes', 'out'],
    ['intimissimi|lpp|knigarn|fotohata|zara|h&m|bershka|pull&bear|mango|uniqlo|reserved|massimo|amazon(?! ?prime)|aliexpress|klarna|printhouse|store ', 'personal.compras', 'out'],
    ['adrenalin|spartak|\\bgym|fitness|crossfit|sportlife|sport ?club', 'personal.gimnasio', 'out'],
    ['decathlon|pharm|apteka|apotek|farmacia|clinic|dent', 'personal.deporte', 'out'],
    ['amazon prime|apple\\.com|itunes|spotify|netflix|youtube|google one|google \\*google|icloud|disney|hbo|prime ?video|primevideo', 'personal.suscripciones', 'out'],
    ['preply|udemy|coursera|domestika|skillshare|llados|skool', 'personal.formacion', 'out'],
    ['lifecell|kyivstar|vodafone|internet|ikea|leroy|epicentr|jysk|rent|alquiler|utilities', 'personal.hogar', 'out'],
    ['cinema|kino|theatre|teatr|museum|museo|concert|ticket|tulotero|fest', 'personal.ocio', 'out'],
    ['atm|cash withdrawal|cajero', 'personal.efectivo', 'out'],
  ].map(([re, cat, dir]) => ({re: new RegExp(re, 'i'), cat, dir: dir || null}));

  const lower = s => String(s || '').toLowerCase();

  // Texto legible del movimiento y nombre del comercio o persona.
  function describe(tx) {
    const info = (tx.remittance_information || []).join(' | ');
    const card = /issued by (.+?)(?: \||$)/i.exec(info);
    const out = tx.credit_debit_indicator === 'DBIT';
    const party = out ? tx.creditor?.name : tx.debtor?.name;
    let merchant = card ? card[1] : (party || '');
    if (!merchant) {
      const firstText = (tx.remittance_information || []).find(x => !/^[A-Z-]+-?\d+$/.test(x) && !/^(BALANCE|CARD|TRANSFER|FEE)/.test(x)) || info;
      merchant = firstText;
    }
    merchant = merchant.replace(/\(fee:[^)]*\)/i, '').replace(/\s+/g, ' ').trim();
    return {merchant: merchant.slice(0, 80), text: info, out, code: tx.bank_transaction_code?.code || ''};
  }

  // Clave estable para aprender: sin números, referencias ni ciudad final.
  function merchantKey(merchant) {
    return lower(merchant)
      .replace(/\(fee:[^)]*\)/g, '')
      .replace(/\*\s*\S+/g, '*')
      .replace(/\/o\/\S+|\/\S+/g, '')
      .replace(/[0-9]+/g, '')
      .replace(/\b(lviv|lvov|warszawa|warsaw|tallinn|dublin|madrid|barcelona|stockholm|berlin|brno|prague|new york|london|kyiv|kiev|mong kok)\b.*$/g, '')
      .replace(/[^a-z&.*áéíóúñ ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || lower(merchant).slice(0, 40);
  }

  function txId(tx) {
    return tx.entry_reference || tx.transaction_id || [tx.booking_date, tx.transaction_amount?.amount, tx.transaction_amount?.currency, (tx.remittance_information || []).join('|')].join('~');
  }

  // Decide la categoría. Orden: corrección de ese movimiento, regla aprendida del comercio, reglas fijas, por defecto.
  function categorize(tx, {learned = {}, overrides = {}} = {}) {
    const d = describe(tx), key = merchantKey(d.merchant), id = txId(tx), dir = d.out ? 'out' : 'in';
    const pick = (cat, source) => (cat = canon(cat), {cat: BY_ID[cat] ? cat : (d.out ? 'personal.otros' : 'ingresos.otros'), source, key, merchant: d.merchant});
    if (overrides[id]) return pick(overrides[id], 'manual');
    const l = learned[key];
    if (l && (!l.dir || l.dir === dir)) return pick(l.cat || l, 'aprendida');
    const hay = d.text + ' | ' + d.merchant;
    for (const r of RULES) if ((!r.dir || r.dir === dir) && r.re.test(hay)) return pick(r.cat, 'regla');
    // Una devolución con tarjeta va a la categoría del gasto que devuelve (resta gasto, no es un ingreso).
    if (d.code === 'CARD' && !d.out) {
      const same = RULES.find(r => r.dir === 'out' && r.re.test(hay));
      return pick(same ? same.cat : 'ingresos.otros', 'devolución');
    }
    if (d.code === 'TRANSFER') return pick(d.out ? 'personal.personas' : 'ingresos.transferencias', 'tipo');
    return pick(d.out ? 'personal.otros' : 'ingresos.otros', 'sin regla');
  }

  // Tipo de cambio a EUR: rates[CUR] = {fecha: unidades por 1 EUR}. Usa la fecha más cercana anterior.
  function toEur(amount, currency, date, rates) {
    if (currency === 'EUR') return amount;
    const table = rates?.[currency];
    if (!table) return null;
    const dates = Object.keys(table).sort();
    let best = dates[0];
    for (const x of dates) { if (x <= date) best = x; else break; }
    const r = table[best];
    return r ? amount / r : null;
  }

  // De los datos crudos de Wise a un libro de movimientos limpio.
  function ledger(transactions, {learned = {}, overrides = {}, rates = {}, accounts = {}} = {}) {
    const all = Array.isArray(transactions) ? transactions : Object.entries(transactions || {}).flatMap(([acc, list]) => (list || []).map(t => ({...t, _account: acc})));
    const seen = new Set(), rows = [];
    for (const tx of all) {
      const id = txId(tx);
      if (seen.has(id)) continue;
      seen.add(id);
      const amount = Number(tx.transaction_amount?.amount || 0) * (tx.credit_debit_indicator === 'DBIT' ? -1 : 1);
      const currency = tx.transaction_amount?.currency || 'EUR';
      const date = tx.booking_date || tx.value_date || tx.transaction_date || '';
      const c = categorize(tx, {learned, overrides});
      const ref = tx.reference_number || String(tx.entry_reference || '').replace(/^\d+\./, '');
      const fee = /^FEE-(.+)$/.exec(ref);
      if (fee) { c.merchant = 'Comisión Wise'; c.parent = fee[1]; }
      const eur = toEur(amount, currency, date, rates);
      rows.push({
        id, date, amount: round(amount), currency, eur: eur == null ? null : round(eur),
        merchant: c.merchant, key: c.key, cat: c.cat, group: BY_ID[c.cat].group, source: c.source,
        pending: tx.status === 'PDNG', code: tx.bank_transaction_code?.code || '',
        account: accounts[tx._account]?.currency || tx._account || '', parent: c.parent || null, ref,
      });
    }
    // La comisión de Wise de un pago va a la misma categoría que el pago (como en Fintonic).
    const byId = Object.fromEntries(rows.map(r => [r.ref, r]));
    for (const r of rows) {
      const p = r.parent && byId[r.parent];
      if (p && r.source !== 'manual') { r.cat = p.cat; r.group = p.group; }
    }
    return rows.sort((a, b) => b.date.localeCompare(a.date) || Math.abs(b.amount) - Math.abs(a.amount));
  }

  const round = n => Math.round(n * 100) / 100;
  const month = d => String(d || '').slice(0, 7);

  // Resumen de un mes (o de todo si month es vacío). Sin lo interno.
  function summary(rows, m = '', {group = ''} = {}) {
    const list = rows.filter(r => r.group !== 'interno' && (!m || month(r.date) === m) && (!group || r.group === group || (group === 'gastos' && r.eur < 0)));
    let income = 0, spend = 0, unknown = 0;
    const byCat = {}, byGroup = {}, byMerchant = {};
    for (const r of list) {
      if (r.eur == null) { unknown++; continue; }
      if (r.eur < 0) spend += -r.eur; else if (r.group === 'ingresos') income += r.eur; else spend -= r.eur; // devolución
      const c = byCat[r.cat] ||= {cat: r.cat, total: 0, n: 0};
      c.total += r.eur; c.n++;
      byGroup[r.group] = (byGroup[r.group] || 0) + r.eur;
      const k = r.cat + '|' + r.key + '|' + (r.fijo || ''), mm = byMerchant[k] ||= {merchant: r.merchant, key: r.key, cat: r.cat, total: 0, n: 0};
      mm.total += r.eur; mm.n++;
    }
    const cats = Object.values(byCat).map(c => ({...c, total: round(c.total), ...BY_ID[c.cat]})).sort((a, b) => a.total - b.total);
    return {
      month: m, income: round(income), spend: round(spend), net: round(income - spend), unknown, count: list.length,
      cats, groups: Object.fromEntries(Object.entries(byGroup).map(([g, v]) => [g, round(v)])),
      merchants: Object.values(byMerchant).map(x => ({...x, total: round(x.total)})).sort((a, b) => a.total - b.total),
    };
  }

  function months(rows) { return [...new Set(rows.map(r => month(r.date)).filter(Boolean))].sort().reverse(); }

  // Recategorizar: solo ese movimiento, o aprender para todo el comercio (y los futuros).
  function recategorize(state, row, cat, {learn = true} = {}) {
    if (!BY_ID[cat]) throw Error('Categoría desconocida: ' + cat);
    const learned = {...(state.learned || {})}, overrides = {...(state.overrides || {})};
    if (learn && row.key) {
      learned[row.key] = {cat, dir: row.eur < 0 || row.amount < 0 ? 'out' : 'in', at: new Date().toISOString().slice(0, 10)};
      delete overrides[row.id];
    } else overrides[row.id] = cat;
    return {learned, overrides};
  }

  // Aplica una corrección sobre filas ya calculadas (para ver el cambio al instante en el móvil).
  function applyLocal(rows, row, cat, learn) {
    const hit = r => learn
      ? r.key === row.key && Math.sign(r.amount) === Math.sign(row.amount) && (r.source !== 'manual' || r.id === row.id)
      : r.id === row.id;
    return rows.map(r => hit(r) ? {...r, cat, group: BY_ID[cat].group, source: learn ? 'aprendida' : 'manual'} : r);
  }

  // Movimientos de KLIMB en el formato de la app de KLIMB (finanzas.json → global.movimientos).
  function klimbMovements(rows) {
    return rows.filter(r => r.group === 'klimb' || r.cat === 'ingresos.klimb').filter(r => r.eur != null).map(r => ({
      fecha: r.date, cat: BY_ID[r.cat].klimb || 'Ventas', que: r.merchant, detalle: 'Wise · ' + r.amount + ' ' + r.currency,
      eur: Math.abs(r.eur), tipo: r.eur < 0 ? 'out' : 'in', origen: 'wise', id: r.id,
    }));
  }

  const api = {CATEGORIES, BY_ID, GROUPS, RULES, describe, merchantKey, txId, categorize, toEur, ledger, summary, months, recategorize, applyLocal, klimbMovements};
  root.SebasFinanzas = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
