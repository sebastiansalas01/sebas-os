// Resumen para verificar movimientos y reembolsos por divisa sin exponer
// importes, contrapartes ni identificadores. Solo cuentas y fechas.
export const CURRENCIES = ['EUR', 'USD', 'GBP'];
const REFUND = /\b(refund|refunded|reembols\w*|devoluci\w*|reversal|reversed|chargeback|returned)\b/i;

export function transactionKey(t) {
  return t.entry_reference || t.transaction_id || [t.booking_date, t.value_date, t.credit_debit_indicator, t.transaction_amount?.amount, t.transaction_amount?.currency, (t.remittance_information || []).join('|')].join('~');
}

export function isRefund(t) {
  if (t.credit_debit_indicator !== 'CRDT') return false;
  const text = [...(t.remittance_information || []), t.note, t.bank_transaction_code?.description, t.bank_transaction_code?.code, t.bank_transaction_code?.sub_code].filter(Boolean).join(' ');
  return REFUND.test(text);
}

export function mergeTransactions(existing = [], incoming = []) {
  const byKey = new Map(existing.map(t => [transactionKey(t), t]));
  for (const t of incoming) byKey.set(transactionKey(t), t);
  return [...byKey.values()].sort((a, b) => String(b.booking_date || b.value_date || '').localeCompare(String(a.booking_date || a.value_date || '')));
}

export function verificationReport(state) {
  const rows = {};
  for (const currency of CURRENCIES) rows[currency] = {accounts: 0, transactions: 0, debits: 0, credits: 0, pending: 0, refunds: 0, first: null, last: null, foreignCurrency: 0};
  for (const [uid, account] of Object.entries(state.accounts || {})) {
    const row = rows[account.currency];
    if (!row) continue;
    row.accounts++;
    for (const t of state.transactions?.[uid] || []) {
      row.transactions++;
      if (t.credit_debit_indicator === 'DBIT') row.debits++;
      if (t.credit_debit_indicator === 'CRDT') row.credits++;
      if (t.status && t.status !== 'BOOK') row.pending++;
      if (isRefund(t)) row.refunds++;
      if (t.transaction_amount?.currency && t.transaction_amount.currency !== account.currency) row.foreignCurrency++;
      const day = t.booking_date || t.value_date || t.transaction_date;
      if (day) { if (!row.first || day < row.first) row.first = day; if (!row.last || day > row.last) row.last = day; }
    }
  }
  const checks = CURRENCIES.map(c => ({currency: c, account: rows[c].accounts > 0, movements: rows[c].transactions > 0, refunds: rows[c].refunds > 0}));
  const movementsOk = checks.every(c => c.account && c.movements);
  return {
    rows, checks,
    movementsOk,
    refundsFoundIn: checks.filter(c => c.refunds).map(c => c.currency),
    // La sincronización automática y el panel de presupuesto quedan bloqueados hasta que
    // haya movimientos en las tres divisas y una persona confirme los reembolsos a mano.
    readyForAutoSync: false,
    note: 'Los reembolsos se detectan por texto y deben confirmarse a mano contra la app de Wise antes de activar la sincronización automática.',
  };
}

export function formatReport(report) {
  const lines = ['Divisa  Cuentas  Movs  Cargos  Abonos  Pendientes  Reembolsos  Desde       Hasta'];
  for (const c of CURRENCIES) {
    const r = report.rows[c];
    lines.push([c.padEnd(6), String(r.accounts).padStart(7), String(r.transactions).padStart(5), String(r.debits).padStart(7), String(r.credits).padStart(7), String(r.pending).padStart(11), String(r.refunds).padStart(11), ' ' + (r.first || '-').padEnd(11), r.last || '-'].join(' '));
  }
  lines.push('', 'Movimientos en EUR, USD y GBP: ' + (report.movementsOk ? 'sí' : 'falta alguna divisa'));
  lines.push('Posibles reembolsos en: ' + (report.refundsFoundIn.join(', ') || 'ninguna divisa todavía'));
  lines.push('Sincronización automática: bloqueada hasta confirmar a mano.');
  return lines.join('\n');
}
