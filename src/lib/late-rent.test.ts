import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { lateRentSeed } from "./late-rent";

const tenant = {
  name: "Ana Vitória",
  rent_amount: 600,
  payment_cycle: "antecipado",
  late_fee_percent: 2,
  interest_percent: 1,
};

describe("lateRentSeed", () => {
  test("uses the charge's own amount and due date when one is given", () => {
    const seed = lateRentSeed(tenant, { amount: 650, due_date: "2026-11-10" });
    assert.equal(seed.amount, 650);
    assert.equal(seed.dueDate, "2026-11-10");
  });

  test("falls back to the monthly rent when there is no charge", () => {
    const seed = lateRentSeed(tenant);
    assert.equal(seed.amount, 600);
    assert.equal(seed.dueDate, null);
  });

  test("carries the tenant's cycle so the calculator keeps the tolerance rule", () => {
    assert.equal(lateRentSeed(tenant).cycle, "antecipado");
    assert.equal(lateRentSeed({ ...tenant, payment_cycle: null }).cycle, null);
  });

  test("carries the contract's penalty and interest", () => {
    const seed = lateRentSeed(tenant);
    assert.equal(seed.lateFeePercent, 2);
    assert.equal(seed.interestPercent, 1);
  });

  test("never invents penalty or interest when the contract has none", () => {
    const seed = lateRentSeed({ name: "X", rent_amount: 500 });
    assert.equal(seed.lateFeePercent, 0);
    assert.equal(seed.interestPercent, 0);
  });

  test("ignores a charge with no amount and keeps the rent", () => {
    const seed = lateRentSeed(tenant, { amount: 0, due_date: "2026-11-10" });
    assert.equal(seed.amount, 600);
    assert.equal(seed.dueDate, null);
  });
});
