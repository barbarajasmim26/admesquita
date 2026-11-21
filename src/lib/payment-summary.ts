export interface SummaryPayment {
  id: string;
  tenant_id: string;
  amount: number | string;
  paid_amount?: number | string | null;
  status: string;
  due_date: string;
  tenants?: { status: string; payment_cycle?: string | null } | null;
}

// Match by reference month, never by the date money was received.
export function livePayments<T extends SummaryPayment>(payments: T[]): T[] {
  const active = payments.filter(p => p.tenants?.status === "active");
  const key = (p: T) => `${p.tenant_id}|${p.due_date.slice(0, 7)}|${Number(p.amount)}`;
  const paidKeys = new Set(active.filter(p => p.status === "paid").map(key));
  const openKeys = new Set<string>();
  return active.filter(p => {
    if (p.status === "paid") return true;
    const k = key(p);
    if (paidKeys.has(k) || openKeys.has(k)) return false;
    openKeys.add(k);
    return true;
  });
}

export function summarizePayments(payments: SummaryPayment[]) {
  const rows = livePayments(payments);
  const sum = (items: SummaryPayment[]) => items.reduce((total, p) => total + Number(p.amount ?? 0), 0);
  const paid = rows.filter(p => p.status === "paid");
  const overdue = rows.filter(p => p.status === "overdue");
  const pending = rows.filter(p => p.status === "pending");
  return {
    previsto: sum(rows),
    recebido: paid.reduce((total, p) => total + Number(p.paid_amount ?? p.amount ?? 0), 0),
    falta: sum(overdue) + sum(pending),
    emAtraso: sum(overdue),
    noPrazo: sum(pending),
    paidCount: paid.length,
    totalCount: rows.length,
  };
}