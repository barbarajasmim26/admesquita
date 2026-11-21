export interface SummaryPayment {
  id: string;
  tenant_id: string;
  amount: number | string;
  paid_amount?: number | string | null;
  status: string;
  due_date: string;
  tenants?: { status: string; payment_cycle?: string | null } | null;
}

export function effectiveDueDate(dueDate: string, cycle?: string | null): string {
  if (cycle !== "antecipado") return dueDate;
  const [year, month, day] = dueDate.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, lastDay));
  return next.toISOString().slice(0, 10);
}

export function paymentStatus(p: Pick<SummaryPayment, "status" | "due_date" | "tenants">, date = new Date().toISOString().slice(0, 10)): string {
  if (p.status !== "pending" && p.status !== "overdue") return p.status;
  return effectiveDueDate(p.due_date, p.tenants?.payment_cycle) < date ? "overdue" : "pending";
}

export function normalizePayments<T extends SummaryPayment>(payments: T[], date = new Date().toISOString().slice(0, 10)): T[] {
  return livePayments(payments).map(p => p.status === "paid" ? p : { ...p, status: paymentStatus(p, date) });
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