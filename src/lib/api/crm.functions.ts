// @ts-nocheck
import { supabase } from "@/integrations/supabase/client";
import { livePayments, normalizePayments, effectiveDueDate, paymentStatus, summarizePayments } from "@/lib/payment-summary";

// All functions now use the standard supabase client.
// In a pure SPA, we cannot use service role keys (admin) securely.
// The user requested "sem pg de autenticação", which usually means 
// RLS is disabled or the client is pre-authenticated.

async function admin() {
  return supabase;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

// Recompute status for pending/overdue rows.
// Ciclo "postecipado" (mora e paga): atrasa no dia seguinte ao vencimento.
// Ciclo "antecipado" (paga e mora): tem 1 mês de tolerância antes de virar atraso.
async function syncOverdue() {
  const s = await admin();
  const t = today();
  const { data: cyc } = await s.from("tenants").select("id, payment_cycle").eq("status", "active").limit(5000);
  const activeIds = new Set((cyc ?? []).map(x => x.id));
  const antecipado = new Set((cyc ?? []).filter((x: any) => x.payment_cycle === "antecipado").map((x: any) => x.id));

  const { data: open } = await s.from("payments").select("id, tenant_id, due_date, status").in("status", ["pending", "overdue"]).limit(5000);
  const toOverdue: string[] = [];
  const toPending: string[] = [];
  for (const p of (open ?? []) as any[]) {
    if (!activeIds.has(p.tenant_id)) continue;
    const late = effectiveDueDate(p.due_date, antecipado.has(p.tenant_id) ? "antecipado" : "postecipado") < t;
    if (late && p.status !== "overdue") toOverdue.push(p.id);
    if (!late && p.status === "overdue") toPending.push(p.id);
  }
  if (toOverdue.length) await s.from("payments").update({ status: "overdue" }).in("id", toOverdue);
  if (toPending.length) await s.from("payments").update({ status: "pending" }).in("id", toPending);
}


// ---------- DASHBOARD ----------
export const getDashboard = async () => {
  await syncOverdue();
  const s = await admin();
  const [propsRes, tenantsRes, paymentsRes, formerRes, contractsRes] = await Promise.all([
    s.from("properties").select("id, category"),
    s.from("tenants").select("id,status"),
    s.from("payments").select("id,amount,paid_amount,status,due_date,paid_date,tenant_id,tenants(status)").limit(5000),
    s.from("former_tenants").select("id"),
    s.from("contracts").select("id, end_date, status, tenants(name)").eq("status", "active"),
  ]);
  // Ignore payments belonging to inactive/former tenants for live KPIs
  if (paymentsRes.error) throw paymentsRes.error;
  const payments = livePayments(paymentsRes.data ?? []);
  const now = new Date();
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const thisMonth = ym(now);
  const receitaMes = payments
    .filter(p => p.status === "paid" && p.paid_date && ym(new Date(p.paid_date + "T12:00:00")) === thisMonth)
    .reduce((a, p) => a + Number(p.paid_amount ?? p.amount ?? 0), 0);
  const previstoMes = payments
    .filter(p => ym(new Date(p.due_date + "T12:00:00")) === thisMonth)
    .reduce((a, p) => a + Number(p.amount ?? 0), 0);
  const inadimplencia = payments
    .filter(p => p.status === "overdue")
    .reduce((a, p) => a + Number(p.amount ?? 0), 0);
  const proximosVencimentos = payments
    .filter(p => p.status !== "paid" && p.due_date >= today())
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, 6);

  const in30 = new Date(now.getTime() + 30 * 86400000).toISOString().slice(0, 10);
  const contractsEndingSoon = (contractsRes.data ?? []).filter((c: any) => c.end_date && c.end_date <= in30 && c.end_date >= today());
  const condominios = (propsRes.data ?? []).filter((p: any) => p.category === "condominio").length;
  const overdueTenantIds = new Set(payments.filter((p: any) => p.status === "overdue").map((p: any) => p.tenant_id));

  const revenueByMonth: { month: string; total: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const k = ym(d);
    const total = payments
      .filter(p => p.paid_date && ym(new Date(p.paid_date + "T12:00:00")) === k)
      .reduce((a, p) => a + Number(p.paid_amount ?? p.amount ?? 0), 0);
    revenueByMonth.push({ month: d.toLocaleDateString("pt-BR", { month: "short" }), total });
  }

  const inactiveCountRes = await s.from("tenants").select("id", { count: "exact", head: true }).eq("status", "inactive");
  const formerTotal = (formerRes.data?.length ?? 0) + (inactiveCountRes.count ?? 0);
  return {
    properties: propsRes.data?.length ?? 0,
    condominios,
    activeTenants: tenantsRes.data?.filter(t => t.status === "active").length ?? 0,
    overdueTenants: overdueTenantIds.size,
    formerTenants: formerTotal,
    receitaMes,
    previstoMes,
    inadimplencia,
    overdueCount: payments.filter(p => p.status === "overdue").length,
    pendingCount: payments.filter(p => p.status === "pending").length,
    proximosVencimentos,
    revenueByMonth,
    contractsEndingSoon: contractsEndingSoon.length,
    contractsEndingList: contractsEndingSoon.slice(0, 5),
  };
};

// ---------- EXPORT ALL (backup JSON) ----------
export const exportAll = async () => {
  const s = await admin();
  const [properties, tenants, formerTenants, contracts, payments, receipts, leads, tasks, expenses, alerts] = await Promise.all([
    s.from("properties").select("*"),
    s.from("tenants").select("*"),
    s.from("former_tenants").select("*"),
    s.from("contracts").select("*"),
    s.from("payments").select("*"),
    s.from("receipts_history").select("*"),
    s.from("leads").select("*"),
    s.from("tasks").select("*"),
    s.from("expenses").select("*"),
    s.from("alerts").select("*"),
  ]);
  return {
    exported_at: new Date().toISOString(),
    properties: properties.data ?? [],
    tenants: tenants.data ?? [],
    former_tenants: formerTenants.data ?? [],
    contracts: contracts.data ?? [],
    payments: payments.data ?? [],
    receipts_history: receipts.data ?? [],
    leads: leads.data ?? [],
    tasks: tasks.data ?? [],
    expenses: expenses.data ?? [],
    alerts: alerts.data ?? [],
  };
};

// ---------- CUSTOM RECEIPT ISSUE ----------
export const issueCustomReceipt = async (data: { tenantId: string; amount: number; referenceMonth: string; notes?: string }) => {
    const s = await admin();
    const year = new Date().getFullYear();
    const { count } = await s.from("receipts_history").select("*", { count: "exact", head: true })
      .gte("issued_at", `${year}-01-01`).lt("issued_at", `${year + 1}-01-01`);
    const seq = String((count ?? 0) + 1).padStart(4, "0");
    const number = `${year}/${seq}`;
    await s.from("receipts_history").insert({
      tenant_id: data.tenantId, amount: data.amount,
      reference_month: data.referenceMonth, notes: data.notes ?? null, receipt_number: number,
    });
    return { ok: true, number };
  };


// ---------- PAYMENTS / FINANCEIRO ----------
export const listPayments = async (data: { month?: string; status?: string; tenantId?: string } = {}) => {
    await syncOverdue();
    const s = await admin();
    let q = s.from("payments").select(
      "id, amount, paid_amount, due_date, paid_date, status, late_fee, interest, notes, tenant_id, contract_id, " +
      "tenants(id, name, phone, status, payment_cycle, late_fee_percent, interest_percent, house_number, cpf, pix_payer, properties(id, name, address))"
    ).order("due_date", { ascending: false });
    if (data.tenantId) q = q.eq("tenant_id", data.tenantId);
    if (data.month) {
      const [y, m] = data.month.split("-").map(Number);
      const start = `${y}-${String(m).padStart(2, "0")}-01`;
      const endDate = new Date(y, m, 0).getDate();
      const end = `${y}-${String(m).padStart(2, "0")}-${String(endDate).padStart(2, "0")}`;
      q = q.gte("due_date", start).lte("due_date", end);
    }
    const { data: rows, error } = await q.limit(2000);
    if (error) throw error;
    const visible = livePayments(rows ?? []);
    return data.status && data.status !== "all" ? visible.filter(p => p.status === data.status) : visible;
  };

export const registerPayment = async (data: { paymentId: string; paidAmount: number; paidDate: string; lateFee?: number; interest?: number; notes?: string }) => {
    const s = await admin();
    const { error } = await s.from("payments").update({
      paid_amount: data.paidAmount,
      paid_date: data.paidDate,
      status: "paid",
      late_fee: data.lateFee ?? 0,
      interest: data.interest ?? 0,
      notes: data.notes ?? null,
    }).eq("id", data.paymentId);
    if (error) throw error;
    // Remove cobranças duplicadas em aberto do mesmo inquilino/valor no mesmo mês
    const { data: cur } = await s.from("payments")
      .select("id, tenant_id, amount, due_date").eq("id", data.paymentId).single();
    if (cur) {
      const d = new Date((cur as any).due_date + "T12:00:00");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      await s.from("payments").delete()
        .eq("tenant_id", (cur as any).tenant_id)
        .eq("amount", (cur as any).amount)
        .neq("id", data.paymentId)
        .neq("status", "paid")
        .gte("due_date", `${d.getFullYear()}-${mm}-01`)
        .lte("due_date", `${d.getFullYear()}-${mm}-${String(last).padStart(2, "0")}`);
    }
    return { ok: true };
  };

export const unmarkPayment = async (data: { paymentId: string }) => {
    const s = await admin();
    const { error } = await s.from("payments").update({
      paid_amount: null, paid_date: null, status: "pending", late_fee: 0, interest: 0,
    }).eq("id", data.paymentId);
    if (error) throw error;
    return { ok: true };
  };

// Manually set / create / clear the payment for a tenant in a specific month.
// status: 'paid' | 'pending' | 'overdue' | 'none' (none = delete the row)
export const setMonthStatus = async (data: { tenantId: string; year: number; month: number; status: "paid" | "pending" | "overdue" | "none"; paidAmount?: number; paidDate?: string; notes?: string }) => {
    const s = await admin();
    const { data: t } = await s.from("tenants").select("id, rent_amount, due_day").eq("id", data.tenantId).single();
    if (!t) throw new Error("Inquilino não encontrado");
    const mm = String(data.month).padStart(2, "0");
    const start = `${data.year}-${mm}-01`;
    const lastDay = new Date(data.year, data.month, 0).getDate();
    const end = `${data.year}-${mm}-${String(lastDay).padStart(2, "0")}`;
    const { data: existing } = await s.from("payments")
      .select("id").eq("tenant_id", data.tenantId).gte("due_date", start).lte("due_date", end).limit(1).maybeSingle();

    if (data.status === "none") {
      if (existing) await s.from("payments").delete().eq("id", existing.id);
      return { ok: true };
    }

    let paymentId = existing?.id;
    if (!paymentId) {
      const { data: ct } = await s.from("contracts").select("id").eq("tenant_id", data.tenantId).eq("status", "active").limit(1).maybeSingle();
      if (!ct) throw new Error("Contrato ativo não encontrado");
      const dueDay = Math.min(Number(t.due_day ?? 10), lastDay);
      const dueDate = `${data.year}-${mm}-${String(dueDay).padStart(2, "0")}`;
      const { data: row, error } = await s.from("payments").insert({
        tenant_id: data.tenantId, contract_id: ct.id,
        amount: Number(t.rent_amount ?? 0), due_date: dueDate, status: "pending",
      }).select("id").single();
      if (error) throw error;
      paymentId = row.id;
    }

    if (data.status === "paid") {
      const today = new Date().toISOString().slice(0, 10);
      const upd: any = { status: "paid", paid_date: data.paidDate || today, paid_amount: data.paidAmount ?? Number(t.rent_amount ?? 0) };
      if (data.notes !== undefined) upd.notes = data.notes || null;
      await s.from("payments").update(upd).eq("id", paymentId);
    } else {
      await s.from("payments").update({ status: data.status, paid_date: null, paid_amount: null, late_fee: 0, interest: 0 }).eq("id", paymentId);
    }
    return { ok: true };
  };

export const createCharge = async (data: { tenantId: string; amount: number; dueDate: string; notes?: string }) => {
    const s = await admin();
    const { data: ct } = await s.from("contracts").select("id").eq("tenant_id", data.tenantId).eq("status", "active").limit(1).single();
    if (!ct) throw new Error("Contrato ativo não encontrado para este inquilino");
    const { error } = await s.from("payments").insert({
      tenant_id: data.tenantId, contract_id: ct.id,
      amount: data.amount, due_date: data.dueDate, status: "pending", notes: data.notes ?? null,
    });
    if (error) throw error;
    return { ok: true };
  };

export const getPaymentForReceipt = async (data: { paymentId: string }) => {
    const s = await admin();
    const { data: p, error } = await s.from("payments").select(
      "id, amount, paid_amount, due_date, paid_date, status, contract_id, tenant_id, " +
      "tenants(id, name, cpf, phone, status, payment_cycle, house_number, late_fee_percent, interest_percent, pix_payer, properties(id, name, address))"
    ).eq("id", data.paymentId).single();
    if (error) throw error;
    return p;
  };

// ---------- INADIMPLENCIA ----------
export const listOverdueByTenant = async () => {
  await syncOverdue();
  const s = await admin();
  const { data, error } = await s.from("payments").select(
    "id, amount, due_date, status, tenant_id, tenants(id, name, phone, status, payment_cycle, properties(name, address))"
  ).limit(5000);
  if (error) throw error;
  const map = new Map<string, { tenant: any; total: number; count: number; oldest: string }>();
  livePayments(data ?? []).filter(p => p.status === "overdue").forEach((p: any) => {
    // skip orphans and inactive tenants — those belong to ex-inquilinos
    if (!p.tenants || p.tenants.status !== "active") return;
    const key = p.tenant_id;
    const due = effectiveDueDate(p.due_date, p.tenants.payment_cycle);
    const cur = map.get(key) ?? { tenant: p.tenants, total: 0, count: 0, oldest: due };
    cur.total += Number(p.amount ?? 0);
    cur.count += 1;
    if (due < cur.oldest) cur.oldest = due;
    map.set(key, cur);
  });
  return Array.from(map.values()).sort((a, b) => a.oldest.localeCompare(b.oldest));
};

// ---------- TENANTS ----------
export const listTenants = async () => {
  const s = await admin();
  const { data, error } = await s.from("tenants").select(
    "id, name, phone, email, cpf, status, rent_amount, due_day, start_date, house_number, properties(id, name, address)"
  ).eq("status", "active").order("name").limit(1000);
  if (error) throw error;
  return data ?? [];
};

export const getTenant = async (data: { id: string }) => {
    await syncOverdue();
    const s = await admin();
    const [{ data: tenant }, { data: contracts }, { data: payments }] = await Promise.all([
      s.from("tenants").select("*, properties(id, name, address)").eq("id", data.id).single(),
      s.from("contracts").select("*").eq("tenant_id", data.id),
      s.from("payments").select("*").eq("tenant_id", data.id).order("due_date", { ascending: false }),
    ]);
    const visible = tenant?.status === "active" ? normalizePayments((payments ?? []).map(p => ({ ...p, tenants: tenant }))) : payments ?? [];
    return { tenant, contracts: contracts ?? [], payments: visible };
  };

export const upsertTenant = async (data: {
    id?: string; name: string; propertyId: string; phone?: string; email?: string; cpf?: string; rg?: string;
    houseNumber?: string; rentAmount: number; dueDay: number; deposit?: number; startDate: string;
    lateFeePercent?: number; interestPercent?: number; notes?: string; pixPayer?: string;
  }) => {
    const s = await admin();
    const payload = {
      name: data.name,
      property_id: data.propertyId,
      phone: data.phone || null,
      email: data.email || null,
      cpf: data.cpf || null,
      ...(data.rg !== undefined ? { rg: data.rg || null } : {}),
      house_number: data.houseNumber || null,
      rent_amount: data.rentAmount,
      due_day: data.dueDay,
      deposit: data.deposit ?? 0,
      start_date: data.startDate,
      late_fee_percent: data.lateFeePercent ?? 2,
      interest_percent: data.interestPercent ?? 1,
      notes: data.notes || null,
      pix_payer: data.pixPayer || null,
      status: "active",
    };
    if (data.id) {
      const { error } = await s.from("tenants").update(payload).eq("id", data.id);
      if (error) throw error;
      return { ok: true, id: data.id };
    }
    const { data: row, error } = await s.from("tenants").insert(payload).select("id").single();
    if (error) throw error;
    // Auto-create active contract
    await s.from("contracts").insert({
      tenant_id: row.id, property_id: data.propertyId,
      rent_amount: data.rentAmount, due_day: data.dueDay, start_date: data.startDate, status: "active",
    });
    return { ok: true, id: row.id };
  };

export const deactivateTenant = async (data: { id: string; exitDate?: string; notes?: string }) => {
  const s = await admin();
  const { data: t } = await s.from("tenants").select("*").eq("id", data.id).single();
  if (!t) throw new Error("Inquilino não encontrado");
  
  // Move to former_tenants table
  await s.from("former_tenants").insert({
    name: t.name,
    property_id: t.property_id,
    house_number: t.house_number,
    phone: t.phone,
    email: t.email,
    cpf: t.cpf,
    start_date: t.start_date,
    exit_date: data.exitDate || today(),
    rent_amount: t.rent_amount,
    deposit: t.deposit,
    due_day: t.due_day,
    notes: data.notes || t.notes,
  });

  await s.from("tenants").update({ status: "inactive" }).eq("id", data.id);
  await s.from("contracts").update({ status: "ended" }).eq("tenant_id", data.id).eq("status", "active");
  return { ok: true };
};

export const reactivateTenant = async (data: { id: string }) => {
  const s = await admin();

  // O id pode ser de um registro de "former_tenants" ou de um inquilino inativo.
  const { data: existing } = await s.from("tenants").select("*").eq("id", data.id).maybeSingle();
  let tenant: any = existing;

  if (!tenant) {
    const { data: f } = await s.from("former_tenants").select("*").eq("id", data.id).maybeSingle();
    if (!f) throw new Error("Registro não encontrado");

    // Procura um inquilino inativo equivalente
    const { data: match } = await s.from("tenants").select("*")
      .eq("property_id", f.property_id).eq("name", f.name).order("created_at", { ascending: false }).limit(1).maybeSingle();

    if (match) {
      tenant = match;
    } else {
      const { data: created, error } = await s.from("tenants").insert({
        name: f.name, property_id: f.property_id, phone: f.phone, email: f.email, cpf: f.cpf,
        house_number: f.house_number, rent_amount: f.rent_amount ?? 0, due_day: f.due_day ?? 10,
        deposit: f.deposit ?? 0, start_date: f.start_date ?? today(), notes: f.notes, status: "active",
      }).select("*").single();
      if (error) throw error;
      tenant = created;
    }
    await s.from("former_tenants").delete().eq("id", f.id);
  } else {
    await s.from("former_tenants").delete().eq("name", tenant.name).eq("property_id", tenant.property_id);
  }

  await s.from("tenants").update({ status: "active", exit_date: null }).eq("id", tenant.id);

  const { data: activeCt } = await s.from("contracts").select("id")
    .eq("tenant_id", tenant.id).eq("status", "active").limit(1).maybeSingle();
  if (!activeCt) {
    await s.from("contracts").insert({
      tenant_id: tenant.id, property_id: tenant.property_id,
      rent_amount: tenant.rent_amount ?? 0, due_day: tenant.due_day ?? 10, start_date: today(), status: "active",
    });
  }

  return { ok: true, id: tenant.id };
};

// ---------- PROPERTIES ----------
export const listProperties = async () => {
  const s = await admin();
  const { data, error } = await s
    .from("properties")
    .select("*, tenants(id, name, phone, rent_amount, due_day, start_date, house_number, status)")
    .order("name");
  if (error) throw error;
  return (data ?? []).map((p: any) => ({
    ...p,
    tenants: (p.tenants ?? []).filter((t: any) => t.status === "active"),
  }));
};

export const getProperty = async (data: { id: string }) => {
  const s = await admin();
  const { data: p } = await s
    .from("properties")
    .select("*, tenants(*)")
    .eq("id", data.id)
    .maybeSingle();
  
  const { data: former } = await s
    .from("former_tenants")
    .select("*")
    .eq("property_id", data.id)
    .order("exit_date", { ascending: false });
    
  const tenants = ((p as any)?.tenants ?? []).filter((t: any) => t.status === "active");
  const formerTenants = former ?? [];
  return { property: p, tenants, formerTenants };
};

export const upsertProperty = async (data: { id?: string; name: string; address?: string; category?: string }) => {
  const s = await admin();
  const payload = { name: data.name, address: data.address || null, category: data.category || "casa" };
  if (data.id) {
    await s.from("properties").update(payload).eq("id", data.id);
    return { ok: true, id: data.id };
  }
  const { data: row } = await s.from("properties").insert(payload).select("id").single();
  return { ok: true, id: row?.id };
};

// ---------- CONTRACTS ----------
export const listContracts = async () => {
  const s = await admin();
  const { data } = await s.from("contracts").select("*, tenants(id, name), properties(id, name)").order("start_date", { ascending: false });
  return data ?? [];
};

// ---------- EX-INQUILINOS / FORMER ----------
export const listFormerTenants = async () => {
  const s = await admin();
  // 1. Get explicit former tenants
  const { data: former } = await s.from("former_tenants").select("*, properties(id, name, address)").order("exit_date", { ascending: false });
  
  // 2. Get inactive tenants that are not in former_tenants yet
  const { data: inactive } = await s.from("tenants").select("*, properties(id, name, address)").eq("status", "inactive");
  
  const formerList = former ?? [];
  const inactiveList = (inactive ?? []).map(t => ({
    ...t,
    exit_date: t.updated_at || t.start_date, // fallback
    is_legacy_inactive: true
  }));

  // Merge and avoid duplicates by name+property
  const merged = [...formerList];
  inactiveList.forEach(t => {
    const exists = merged.some(f => f.name === t.name && f.property_id === t.property_id);
    if (!exists) merged.push(t);
  });

  return merged.sort((a, b) => (b.exit_date || "").localeCompare(a.exit_date || ""));
};

export const getFormerTenant = async (data: { id: string }) => {
  const s = await admin();
  // Try former_tenants first
  const { data: f } = await s.from("former_tenants").select("*, properties(id, name, address)").eq("id", data.id).maybeSingle();
  if (f) return { tenant: f };

  // Try inactive tenants
  const { data: t } = await s.from("tenants").select("*, properties(id, name, address)").eq("id", data.id).eq("status", "inactive").maybeSingle();
  if (t) return { tenant: { ...t, exit_date: t.updated_at } };

  throw new Error("Inquilino não encontrado");
};

export const endTenancy = async (data: { tenantId: string; endDate: string; notes?: string }) => {
  return deactivateTenant({ id: data.tenantId, exitDate: data.endDate, notes: data.notes });
};

// ---------- EXPENSES ----------
export const listExpenses = async (data: { month?: string; propertyId?: string } = {}) => {
  const s = await admin();
  let q = s.from("expenses").select("*, properties(id, name)").order("expense_date", { ascending: false });
  if (data.propertyId) q = q.eq("property_id", data.propertyId);
  if (data.month) {
    const [y, m] = data.month.split("-").map(Number);
    const start = `${y}-${String(m).padStart(2, "0")}-01`;
    const last = new Date(y, m, 0).getDate();
    const end = `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
    q = q.gte("expense_date", start).lte("expense_date", end);
  }
  const { data: rows } = await q;
  return rows ?? [];
};

export const upsertExpense = async (data: { id?: string; description: string; amount: number; date: string; category?: string; propertyId?: string }) => {
  const s = await admin();
  const payload = { description: data.description, amount: data.amount, expense_date: data.date, category: data.category || "outros", property_id: data.propertyId };
  if (data.id) {
    await s.from("expenses").update(payload).eq("id", data.id);
    return { ok: true, id: data.id };
  }
  const { data: row } = await s.from("expenses").insert(payload).select("id").single();
  return { ok: true, id: row?.id };
};

// ---------- RECEIPTS ----------
export const listReceipts = async (data: { tenantId?: string } = {}) => {
  const s = await admin();
  let q = s.from("receipts_history").select("*, tenants(id, name, cpf, phone, house_number, pix_payer, properties(id, name, address))").order("issued_at", { ascending: false });
  if (data.tenantId) q = q.eq("tenant_id", data.tenantId);
  const { data: rows } = await q;
  return rows ?? [];
};

export const registerReceipt = async (data: { tenantId: string; amount: number; referenceMonth: string; notes?: string; receiptNumber: string }) => {
  const s = await admin();
  await s.from("receipts_history").insert({
    tenant_id: data.tenantId, amount: data.amount, reference_month: data.referenceMonth, notes: data.notes, receipt_number: data.receiptNumber
  });
  return { ok: true };
};

export const getAnyPaymentForReceipt = async (data: { tenantId: string }) => {
  const s = await admin();
  const { data: p } = await s.from("payments").select("*, tenants(*)").eq("tenant_id", data.tenantId).order("due_date", { ascending: false }).limit(1).maybeSingle();
  return p;
};

// ---------- REPORTS ----------
export const getFinancialReport = async (data: { year: number }) => {
  const s = await admin();
  const start = `${data.year}-01-01`;
  const end = `${data.year}-12-31`;
  const [paymentsRes, expensesRes] = await Promise.all([
    s.from("payments").select("amount, paid_amount, paid_date, status").gte("paid_date", start).lte("paid_date", end).eq("status", "paid"),
    s.from("expenses").select("amount, expense_date").gte("expense_date", start).lte("expense_date", end),
  ]);
  const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const revenue = new Array(12).fill(0);
  const expenses = new Array(12).fill(0);
  (paymentsRes.data ?? []).forEach(p => {
    const m = new Date(p.paid_date!).getMonth();
    revenue[m] += Number(p.paid_amount ?? p.amount ?? 0);
  });
  (expensesRes.data ?? []).forEach(e => {
    const m = new Date(e.expense_date).getMonth();
    expenses[m] += Number(e.amount ?? 0);
  });
  return months.map((name, i) => ({ name, revenue: revenue[i], expenses: expenses[i], profit: revenue[i] - expenses[i] }));
};

// ---------- ASSISTANT / BOT ----------
export const getAssistantSuggestions = async () => {
  await syncOverdue();
  const s = await admin();
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const in30 = new Date(now.getTime() + 30 * 86400000).toISOString().slice(0, 10);

  const [paymentsRes, contractsRes, propertiesRes] = await Promise.all([
    s.from("payments").select("id, amount, due_date, status, tenant_id, tenants(name, status)").limit(5000),
    s.from("contracts").select("id, end_date, tenants(name)").eq("status", "active").lte("end_date", in30).gte("end_date", todayStr),
    s.from("properties").select("id, name, tenants(id, status)"),
  ]);

  const suggestions: any[] = [];

  // 1. Inadimplência
  const overdue = livePayments(paymentsRes.data ?? []).filter(p => p.status === "overdue");
  if (overdue.length > 0) {
    const total = overdue.reduce((a, p) => a + Number(p.amount), 0);
    suggestions.push({
      id: "overdue",
      title: "Cobranças atrasadas",
      description: `Existem ${overdue.length} cobranças em atraso totalizando ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(total)}.`,
      action: "Ver inadimplência",
      link: "/inadimplencia",
      severity: "destructive"
    });
  }

  // 2. Contratos vencendo
  const contracts = contractsRes.data ?? [];
  if (contracts.length > 0) {
    suggestions.push({
      id: "contracts",
      title: "Contratos vencendo",
      description: `${contracts.length} contrato(s) vencem nos próximos 30 dias.`,
      action: "Ver contratos",
      link: "/contratos",
      severity: "warning"
    });
  }

  // 3. Imóveis vagos
  const vacant = (propertiesRes.data ?? []).filter((p: any) => !p.tenants || p.tenants.filter((t: any) => t.status === "active").length === 0);
  if (vacant.length > 0) {
    suggestions.push({
      id: "vacant",
      title: "Imóveis vagos",
      description: `Você tem ${vacant.length} imóvel(eis) sem inquilinos ativos no momento.`,
      action: "Ver imóveis",
      link: "/imoveis",
      severity: "info"
    });
  }

  return suggestions;
};

// ---------- BOT SUGGESTIONS ----------
export const listBotSuggestions = async (): Promise<any[]> => {
  // Stub: returns no pending suggestions. Real logic to be wired later.
  return [];
};

export const resolveBotSuggestion = async (_args?: any) => {
  // Stub: acknowledges a suggestion resolution. No-op until bot_actions wiring is restored.
  return { ok: true };
};

// ---------- DEMO SEED ----------
export const seedDemoLeads = async () => {
  // Stub: demo seeding disabled in production data.
  return { ok: true, inserted: 0 };
};

// ---------- REPORTS (aggregated) ----------
export const getReports = async () => {
  await syncOverdue();
  const s = await admin();
  const year = new Date().getFullYear();
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const [paymentsRes, expensesRes, propsRes, tenantsRes] = await Promise.all([
    s.from("payments").select("id, tenant_id, amount, paid_amount, paid_date, status, due_date, tenants(status)").limit(5000),
    s.from("expenses").select("amount, expense_date").gte("expense_date", start).lte("expense_date", end),
    s.from("properties").select("id, name"),
    s.from("tenants").select("id, property_id, status").eq("status", "active"),
  ]);
  const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const received = new Array(12).fill(0);
  const expByMonth = new Array(12).fill(0);
  let totalReceived = 0;
  let totalOverdue = 0;
  (paymentsRes.data ?? []).forEach((p: any) => {
    if (p.status === "paid" && p.paid_date) {
      const d = new Date(p.paid_date);
      if (d.getFullYear() === year) {
        const v = Number(p.paid_amount ?? p.amount ?? 0);
        received[d.getMonth()] += v;
        totalReceived += v;
      }
    }
  });
  totalOverdue = livePayments(paymentsRes.data ?? []).filter(p => p.status === "overdue").reduce((a, p) => a + Number(p.amount ?? 0), 0);
  let totalExpenses = 0;
  (expensesRes.data ?? []).forEach((e: any) => {
    const m = new Date(e.expense_date).getMonth();
    const v = Number(e.amount ?? 0);
    expByMonth[m] += v;
    totalExpenses += v;
  });
  const cashflow = months.map((name, i) => ({
    month: name,
    received: received[i],
    expenses: expByMonth[i],
    profit: received[i] - expByMonth[i],
  }));
  const tenantsByProp = new Map<string, number>();
  (tenantsRes.data ?? []).forEach((t: any) => {
    if (!t.property_id) return;
    tenantsByProp.set(t.property_id, (tenantsByProp.get(t.property_id) ?? 0) + 1);
  });
  const occupancyByProperty = (propsRes.data ?? []).map((p: any) => ({
    property: p.name,
    tenants: tenantsByProp.get(p.id) ?? 0,
  }));
  return {
    totalReceived,
    totalOverdue,
    totalExpenses,
    profit: totalReceived - totalExpenses,
    cashflow,
    occupancyByProperty,
  };
};

// ---------- TASKS / AGENDA ----------
export const listTasks = async (data: { status?: string } = {}) => {
  const s = await admin();
  let q = s.from("tasks").select("*, tenants(id,name), leads(id,name), properties(id,name)").order("due_date", { ascending: true });
  if (data?.status) q = q.eq("status", data.status);
  const { data: rows, error } = await q.limit(500);
  if (error) throw error;
  return rows ?? [];
};

export const upsertTask = async (data: {
  id?: string; title: string; description?: string; dueDate: string; dueTime?: string;
  priority?: string; tenantId?: string; leadId?: string; propertyId?: string;
}) => {
  const s = await admin();
  const payload: any = {
    title: data.title,
    description: data.description || null,
    due_date: data.dueDate,
    due_time: data.dueTime || null,
    priority: data.priority || "normal",
    tenant_id: data.tenantId || null,
    lead_id: data.leadId || null,
    property_id: data.propertyId || null,
  };
  if (data.id) {
    const { error } = await s.from("tasks").update(payload).eq("id", data.id);
    if (error) throw error;
    return { ok: true, id: data.id };
  }
  payload.status = "pending";
  const { data: row, error } = await s.from("tasks").insert(payload).select("id").single();
  if (error) throw error;
  return { ok: true, id: row.id };
};

export const toggleTaskStatus = async (data: { id: string; status: string }) => {
  const s = await admin();
  const patch: any = { status: data.status };
  if (data.status === "done") patch.completed_at = new Date().toISOString();
  else patch.completed_at = null;
  const { error } = await s.from("tasks").update(patch).eq("id", data.id);
  if (error) throw error;
  return { ok: true };
};

export const deleteTask = async (data: { id: string }) => {
  const s = await admin();
  const { error } = await s.from("tasks").delete().eq("id", data.id);
  if (error) throw error;
  return { ok: true };
};

// ---------- LEADS / CRM ----------
const LEAD_STATUS_LABEL: Record<string, string> = {
  novo: "Novo",
  contato: "Em Contato",
  visita: "Visita Agendada",
  proposta: "Proposta",
  fechado: "Fechado",
  perdido: "Perdido",
};

export const listLeads = async () => {
  const s = await admin();
  const [leadsRes, actsRes] = await Promise.all([
    s.from("leads").select("*, properties(id,name)").order("created_at", { ascending: false }),
    s.from("lead_activities").select("lead_id, activity_date").order("activity_date", { ascending: false }),
  ]);
  if (leadsRes.error) throw leadsRes.error;
  if (actsRes.error) throw actsRes.error;
  // Most recent activity per lead (first row wins since already ordered desc)
  const lastContact: Record<string, string> = {};
  for (const a of (actsRes.data ?? []) as any[]) {
    if (!lastContact[a.lead_id]) lastContact[a.lead_id] = a.activity_date;
  }
  return ((leadsRes.data ?? []) as any[]).map((l) => ({
    ...l,
    last_contact_at: lastContact[l.id] ?? l.created_at,
  }));
};

export const upsertLead = async (data: {
  id?: string; name: string; phone?: string; email?: string; source?: string;
  interest?: string; budget?: number; propertyId?: string; status?: string; notes?: string;
  nextFollowup?: string;
}) => {
  const s = await admin();
  const payload: any = {
    name: data.name,
    phone: data.phone || null,
    email: data.email || null,
    source: data.source || null,
    interest: data.interest || null,
    budget: data.budget ?? null,
    property_id: data.propertyId || null,
    status: data.status || "novo",
    notes: data.notes || null,
    next_followup: data.nextFollowup || null,
  };
  if (data.id) {
    const { error } = await s.from("leads").update(payload).eq("id", data.id);
    if (error) throw error;
    return { ok: true, id: data.id };
  }
  const { data: row, error } = await s.from("leads").insert(payload).select("id").single();
  if (error) throw error;
  await s.from("lead_activities").insert({ lead_id: row.id, type: "criado", description: "Lead cadastrado no funil" });
  return { ok: true, id: row.id };
};

export const updateLeadStatus = async (data: { id: string; status: string }) => {
  const s = await admin();
  const { error } = await s.from("leads").update({ status: data.status }).eq("id", data.id);
  if (error) throw error;
  await s.from("lead_activities").insert({
    lead_id: data.id,
    type: "status",
    description: `Movido para: ${LEAD_STATUS_LABEL[data.status] ?? data.status}`,
  });
  return { ok: true };
};

export const deleteLead = async (data: { id: string }) => {
  const s = await admin();
  const { error } = await s.from("leads").delete().eq("id", data.id);
  if (error) throw error;
  return { ok: true };
};

// ---------- LEAD ACTIVITIES (timeline de follow-up) ----------
export const listLeadActivities = async (data: { leadId: string }) => {
  const s = await admin();
  const { data: rows, error } = await s
    .from("lead_activities")
    .select("*")
    .eq("lead_id", data.leadId)
    .order("activity_date", { ascending: false })
    .limit(100);
  if (error) throw error;
  return rows ?? [];
};

export const addLeadActivity = async (data: { leadId: string; type: string; description?: string }) => {
  const s = await admin();
  const { error } = await s.from("lead_activities").insert({
    lead_id: data.leadId,
    type: data.type,
    description: data.description || null,
  });
  if (error) throw error;
  return { ok: true };
};

// ---------- ALERTS ----------
export const listAlerts = async () => {
  await syncOverdue();
  const s = await admin();
  // Pull saved alerts
  const { data: stored } = await s.from("alerts").select("*").order("created_at", { ascending: false }).limit(50);

  // Build derived live alerts: overdue payments + contracts ending
  const todayStr = today();
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const [overdueRes, endingRes] = await Promise.all([
    s.from("payments").select("id, amount, due_date, status, tenant_id, tenants(name, status, payment_cycle)")
      .limit(5000),
    s.from("contracts").select("id, end_date, tenant_id, tenants(name, status)")
      .eq("status", "active").gte("end_date", todayStr).lte("end_date", in30),
  ]);

  const live: any[] = [];
  const overdueRows = livePayments(overdueRes.data ?? []).filter(p => p.status === "overdue");
  overdueRows.forEach((p: any) => {
    if (!p.tenants || p.tenants.status !== "active") return;
    live.push({
      id: `ov-${p.id}`,
      type: "overdue",
      title: `Aluguel atrasado — ${p.tenants.name}`,
      message: `Vencido em ${new Date(effectiveDueDate(p.due_date, p.tenants.payment_cycle) + "T12:00:00").toLocaleDateString("pt-BR")} · R$ ${Number(p.amount).toFixed(2)}`,
      date: effectiveDueDate(p.due_date, p.tenants.payment_cycle),
      tenant_id: p.tenant_id,
      tenant_name: p.tenants.name,
      payment_id: p.id,
    });
  });
  (endingRes.data ?? []).forEach((c: any) => {
    if (!c.tenants || c.tenants.status !== "active") return;
    live.push({
      id: `end-${c.id}`,
      type: "expiring",
      title: `Contrato vencendo — ${c.tenants.name}`,
      message: `Vence em ${new Date(c.end_date + "T12:00:00").toLocaleDateString("pt-BR")}`,
      date: c.end_date,
      tenant_id: c.tenant_id,
      tenant_name: c.tenants.name,
    });
  });

  const overdueIds = new Set(overdueRows.map(p => p.tenant_id));
  const all = [...(stored ?? []).filter(a => a.type !== "overdue" || overdueIds.has(a.tenant_id)), ...live];
  return all.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
};

// ---------- CALENDARIO ----------
export const listMonthPayments = async (data: { year: number; month: number }) => {
  await syncOverdue();
  const s = await admin();
  const mm = String(data.month).padStart(2, "0");
  const start = `${data.year}-${mm}-01`;
  const last = new Date(data.year, data.month, 0).getDate();
  const end = `${data.year}-${mm}-${String(last).padStart(2, "0")}`;
  // Auto-generate pending payments for active tenants missing this month
  const { data: activeTenants } = await s.from("tenants")
    .select("id, rent_amount, due_day, contracts!inner(id, status)")
    .eq("status", "active");
  if (activeTenants && activeTenants.length) {
    const { data: existing } = await s.from("payments")
      .select("tenant_id").gte("due_date", start).lte("due_date", end).limit(5000);
    const has = new Set((existing ?? []).map((r: any) => r.tenant_id));
    // Quem pagou dentro deste mês (ex.: pagou o mês anterior agora) não recebe cobrança automática nova
    const { data: paidHere } = await s.from("payments")
      .select("tenant_id").eq("status", "paid").gte("paid_date", start).lte("paid_date", end).limit(5000);
    (paidHere ?? []).forEach((r: any) => has.add(r.tenant_id));
    const toInsert: any[] = [];
    for (const t of activeTenants as any[]) {
      if (has.has(t.id)) continue;
      const activeContract = (t.contracts ?? []).find((c: any) => c.status === "active");
      if (!activeContract) continue;
      const dueDay = Math.min(Number(t.due_day ?? 10), last);
      toInsert.push({
        tenant_id: t.id,
        contract_id: activeContract.id,
        amount: Number(t.rent_amount ?? 0),
        due_date: `${data.year}-${mm}-${String(dueDay).padStart(2, "0")}`,
        status: "pending",
      });
    }
    if (toInsert.length) await s.from("payments").insert(toInsert);
  }
  await syncOverdue();
  const { data: rows, error } = await s.from("payments")
    .select("id, tenant_id, amount, due_date, status, tenants(name, status, properties(name))")
    .gte("due_date", start).lte("due_date", end).limit(2000);
  if (error) throw error;
  return livePayments(rows ?? []);
};

// ---------- PAINEL DO MÊS ----------
export const getMonthPanel = async (data: { year: number; month: number }) => {
  await syncOverdue();
  const s = await admin();
  const mm = String(data.month).padStart(2, "0");
  const start = `${data.year}-${mm}-01`;
  const lastDay = new Date(data.year, data.month, 0).getDate();
  const end = `${data.year}-${mm}-${String(lastDay).padStart(2, "0")}`;

  const [payRes, expRes] = await Promise.all([
    s.from("payments").select(
      "id, amount, paid_amount, due_date, paid_date, status, notes, tenant_id, tenants(id, name, phone, status, payment_cycle, due_day, pix_payer, house_number, properties(id, name))"
    ).gte("due_date", start).lte("due_date", end).limit(5000),
    s.from("expenses").select("amount, description, expense_date").gte("expense_date", start).lte("expense_date", end),
  ]);

  if (payRes.error) throw payRes.error;
  if (expRes.error) throw expRes.error;
  const rows = livePayments((payRes.data ?? []) as any[]);
  const summary = summarizePayments(rows);
  const num = (v: any) => Number(v ?? 0);
  const previsto = rows.reduce((a, p) => a + num(p.amount), 0);
  const recebido = rows.filter((p) => p.status === "paid").reduce((a, p) => a + num(p.paid_amount ?? p.amount), 0);
  const overdue = rows.filter((p) => p.status === "overdue");
  const pending = rows.filter((p) => p.status === "pending");

  const t = today();
  const in7 = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const dueThisWeek = pending.filter((p) => p.due_date >= t && p.due_date <= in7)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));

  const despesas = (expRes.data ?? []).reduce((a: number, e: any) => a + num(e.amount), 0);

  return {
    year: data.year,
    month: data.month,
    ...summary,
    despesas,
    lucro: recebido - despesas,
    overdue: overdue.sort((a, b) => a.due_date.localeCompare(b.due_date)),
    pending,
    dueThisWeek,
    expenses: expRes.data ?? [],
  };
};

// ---------- CONTRATOS: FIM E REAJUSTE ----------
export const getContractWatch = async (data: { percent?: number } = {}) => {
  const s = await admin();
  const percent = data.percent ?? 4.5;
  const { data: rows } = await s.from("contracts")
    .select("id, start_date, end_date, rent_amount, readjustment_index, status, tenants(id, name, phone, status), properties(id, name)")
    .eq("status", "active").limit(2000);

  const now = new Date();
  const t = today();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const in30 = iso(new Date(now.getTime() + 30 * 86400000));
  const in60 = iso(new Date(now.getTime() + 60 * 86400000));

  const ending: any[] = [];
  const readjust: any[] = [];

  for (const c of ((rows ?? []) as any[])) {
    if (!c.tenants || c.tenants.status !== "active") continue;
    if (c.end_date && c.end_date >= t && c.end_date <= in60) {
      ending.push({ ...c, daysLeft: Math.round((new Date(c.end_date + "T12:00:00").getTime() - now.getTime()) / 86400000), urgency: c.end_date <= in30 ? "alta" : "media" });
    }
    if (c.start_date) {
      const st = new Date(c.start_date + "T12:00:00");
      const monthsElapsed = (now.getFullYear() - st.getFullYear()) * 12 + (now.getMonth() - st.getMonth());
      if (monthsElapsed >= 12 && monthsElapsed % 12 <= 1) {
        const oldAmount = Number(c.rent_amount ?? 0);
        readjust.push({
          ...c,
          years: Math.floor(monthsElapsed / 12),
          oldAmount,
          newAmount: Math.round(oldAmount * (1 + percent / 100) * 100) / 100,
          percent,
          indexName: c.readjustment_index ?? "IGPM",
        });
      }
    }
  }
  ending.sort((a, b) => (a.end_date ?? "").localeCompare(b.end_date ?? ""));
  return { percent, ending, readjust };
};


// ---------- VISÃO DIÁRIA (v2) ----------
export const getDailyOverview = async () => {
  await syncOverdue();
  const s = await admin();
  const [tRes, pRes, cRes] = await Promise.all([
    s.from("tenants").select("id, name, phone, rent_amount, due_day, house_number, payment_cycle, pix_payer, properties(id, name)").eq("status", "active").order("name").limit(2000),
    s.from("payments").select("id, tenant_id, amount, paid_amount, due_date, paid_date, status, tenants(status, payment_cycle)").limit(10000),
    s.from("contracts").select("id, tenant_id, end_date, start_date, rent_amount, renewal_status, new_rent_amount, readjustment_index").eq("status", "active").limit(2000),
  ]);
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const yearAgo = new Date(now.getFullYear() - 1, now.getMonth(), 1).toISOString().slice(0, 10);
  const t = today();
  const byTenant = new Map<string, any[]>();
  for (const p of livePayments(pRes.data ?? []) as any[]) {
    const bucket = byTenant.get(p.tenant_id) ?? [];
    bucket.push(p);
    byTenant.set(p.tenant_id, bucket);
  }
  const contractBy = new Map<string, any>();
  for (const c of (cRes.data ?? []) as any[]) contractBy.set(c.tenant_id, c);

  return ((tRes.data ?? []) as any[]).map((tn) => {
    const pays = byTenant.get(tn.id) ?? [];
    const currentMonth = pays.filter((p) => p.due_date.slice(0, 7) === ym);
    const cur = currentMonth.find(p => p.status === "overdue") ?? currentMonth.find(p => p.status === "pending") ?? currentMonth[0];
    const recent = pays.filter((p) => p.due_date >= yearAgo && p.due_date <= t);
    const paidOnTime = recent.filter((p) => p.status === "paid" && p.paid_date && p.paid_date <= effectiveDueDate(p.due_date, tn.payment_cycle)).length;
    const paidLate = recent.filter((p) => p.status === "paid" && p.paid_date && p.paid_date > effectiveDueDate(p.due_date, tn.payment_cycle)).length;
    const overdue = pays.filter((p) => p.status === "overdue");
    const overdueTotal = overdue.reduce((a, p) => a + Number(p.amount ?? 0), 0);
    const c = contractBy.get(tn.id) ?? null;
    const daysToEnd = c?.end_date ? Math.round((new Date(c.end_date + "T12:00:00").getTime() - now.getTime()) / 86400000) : null;
    let currentStatus = "sem_cobranca";
    if (cur) currentStatus = cur.status;
    const late = overdue.length > 0;
    const behavior = late ? "atrasado" : paidLate > paidOnTime ? "costuma_atrasar" : "em_dia";
    return {
      ...tn,
      current: cur ?? null,
      currentStatus,
      overdueCount: overdue.length,
      overdueTotal,
      oldestOverdue: overdue.map(p => effectiveDueDate(p.due_date, tn.payment_cycle)).sort()[0] ?? null,
      paidOnTime, paidLate,
      behavior,
      contract: c,
      daysToEnd,
    };
  });
};

export const setRenewal = async (data: { contractId: string; renewalStatus: string; newRentAmount?: number | null }) => {
  const s = await admin();
  const { error } = await s.from("contracts").update({
    renewal_status: data.renewalStatus,
    new_rent_amount: data.newRentAmount ?? null,
  }).eq("id", data.contractId);
  if (error) throw error;
  return { ok: true };
};
