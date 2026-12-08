import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { livePayments, normalizePayments, effectiveDueDate, paymentStatus, summarizePayments, type SummaryPayment } from "./payment-summary";

const payment = (fields: Partial<SummaryPayment> = {}): SummaryPayment => ({
  id: "rent", tenant_id: "tenant", amount: 600, status: "pending", due_date: "2026-11-10",
  tenants: { status: "active", payment_cycle: "antecipado" }, ...fields,
});

describe("dashboard payment totals", () => {
  test("advance cycle stays in time until next month's deadline", () => {
    assert.equal(paymentStatus(payment(), "2026-11-21"), "pending");
    assert.equal(paymentStatus(payment(), "2026-12-10"), "pending");
    assert.equal(paymentStatus(payment(), "2026-12-11"), "overdue");
  });
  test("arrears cycle becomes overdue the next day", () => {
    assert.equal(paymentStatus(payment({ tenants: { status: "active", payment_cycle: "postecipado" } }), "2026-11-11"), "overdue");
  });
  test("month end deadline is clamped, not rolled into March", () => {
    assert.equal(effectiveDueDate("2026-01-31", "antecipado"), "2026-02-28");
  });
  test("classification leaves settled payment object untouched", () => {
    const settled = payment({ status: "paid", paid_amount: 650 });
    assert.equal(normalizePayments([settled], "2027-01-01")[0], settled);
    assert.equal(settled.paid_amount, 650);
  });
  test("in-time payments are not arrears", () => {
    const totals = summarizePayments([payment({ amount: 8000 })]);
    assert.equal(totals.emAtraso, 0);
    assert.equal(totals.noPrazo, 8000);
  });
  test("paid reference month suppresses duplicate open rent", () => {
    assert.equal(livePayments([payment(), payment({ id: "paid", status: "paid" })]).length, 1);
  });
  test("paid extras do not cancel another tenant's outstanding rent", () => {
    const totals = summarizePayments([payment({ status: "paid", paid_amount: 650 }), payment({ id: "other", tenant_id: "other", status: "overdue" })]);
    assert.equal(totals.recebido, 650);
    assert.equal(totals.falta, 600);
  });
  test("previous month paid does not erase a different reference month", () => {
    assert.equal(livePayments([payment(), payment({ id: "oct", status: "paid", due_date: "2026-10-10" })]).length, 2);
  });
  test("inactive and orphan payments do not count as current arrears", () => {
    assert.equal(summarizePayments([payment({ status: "overdue", tenants: { status: "inactive" } }), payment({ tenants: null })]).emAtraso, 0);
  });
  test("separate fossa charge remains outstanding", () => {
    assert.equal(summarizePayments([payment({ status: "paid" }), payment({ id: "fossa", amount: 50, status: "overdue" })]).emAtraso, 50);
  });
});