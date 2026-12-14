import { test } from "node:test";
import { strict as assert } from "node:assert";
import { documentSelectionError, documentCpf } from "./document-rules";

test("front and back photos are accepted within the size limit", () => {
  assert.equal(documentSelectionError([{ type: "image/jpeg", size: 1000 }, { type: "image/png", size: 5 * 1024 * 1024 }]), null);
});
test("a third photo is rejected", () => {
  assert.notEqual(documentSelectionError([{ type: "image/jpeg", size: 100 }], 2), null);
});
test("unsupported files and oversized photos are rejected", () => {
  assert.notEqual(documentSelectionError([{ type: "application/pdf", size: 100 }]), null);
  assert.notEqual(documentSelectionError([{ type: "image/jpeg", size: 5 * 1024 * 1024 + 1 }]), null);
});
test("CPF formatting keeps every provided digit and rejects incomplete IDs", () => {
  assert.equal(documentCpf("22222222222"), "222.222.222-22");
  assert.equal(documentCpf("222.222.222-22"), "222.222.222-22");
  assert.equal(documentCpf("222222"), null);
});