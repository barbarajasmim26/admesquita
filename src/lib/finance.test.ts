import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { calcLateFee } from "./finance";
import { effectiveDueDate } from "./payment-summary";

describe("late rent calculator", () => {
  test("600 rent with 2 percent penalty and 1 percent monthly interest over 30 days totals 618", () => {
    assert.deepEqual(calcLateFee(600, "2026-11-08", "2026-12-08", 2, 1), { multa: 12, juros: 6, total: 618 });
  });
  test("no penalty or interest on the deadline", () => {
    assert.deepEqual(calcLateFee(600, "2026-12-08", "2026-12-08", 2, 1), { multa: 0, juros: 0, total: 600 });
  });
  test("15 days accrues half of monthly simple interest", () => {
    assert.equal(calcLateFee(600, "2026-11-23", "2026-12-08", 0, 1).juros, 3);
  });
  test("advance payment cycle respects one month grace", () => {
    assert.equal(calcLateFee(600, effectiveDueDate("2026-11-10", "antecipado"), "2026-12-08", 2, 1).total, 600);
  });
});