// Builds the prefill for the late-rent calculator from a tenant and, when
// available, the specific charge being questioned. It never invents money:
// missing penalty/interest stay at zero.

export type LateRentSeed = {
  tenantName: string | null;
  amount: number;
  dueDate: string | null;
  cycle: string | null;
  lateFeePercent: number;
  interestPercent: number;
};

type TenantLike = {
  name?: string | null;
  rent_amount?: number | string | null;
  payment_cycle?: string | null;
  late_fee_percent?: number | string | null;
  interest_percent?: number | string | null;
};

type PaymentLike = {
  amount?: number | string | null;
  due_date?: string | null;
} | null | undefined;

function num(value: unknown, fallback = 0): number {
  const parsed = typeof value === "string" ? parseFloat(value.replace(",", ".")) : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function lateRentSeed(tenant: TenantLike, payment?: PaymentLike): LateRentSeed {
  const hasCharge = !!payment && Number(payment.amount) > 0 && !!payment.due_date;
  return {
    tenantName: tenant.name ?? null,
    amount: hasCharge ? num(payment!.amount, num(tenant.rent_amount)) : num(tenant.rent_amount),
    dueDate: hasCharge ? payment!.due_date! : null,
    cycle: tenant.payment_cycle ?? null,
    lateFeePercent: num(tenant.late_fee_percent),
    interestPercent: num(tenant.interest_percent),
  };
}
