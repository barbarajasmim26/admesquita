import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { livePayments, summarizePayments, type SummaryPayment } from "./payment-summary";

const payment = (fields: Partial<SummaryPayment> = {}): SummaryPayment => ({
  id: "rent", tenant_id: "tenant", amount: 600, status: "pending", due_date: "2026-11-10",
  tenants: { status: "active", payment_cycle: "antecipado" }, ...fields,
});

describe("dashboard payment totals", () => {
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