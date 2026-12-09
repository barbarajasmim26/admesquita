import { test } from "node:test";
import { strict as assert } from "node:assert";
import { assistantHistory } from "./assistant-history";

test("subsequent turns retain CPF and RG from the previous generated contract", () => {
  const history = assistantHistory([{ role: "assistant", content: "PDF pronto", toolTrace: [{
    name: "prepare_contract_copy", args: { tenantId: "source" }, result: {
      __action: "download_contract_pdf", contractData: { tenantName: "Yana", tenantCpf: "222.222.222-22", tenantRg: "222222 SSP/CE" },
    },
  }] }]);
  assert.ok(history[0].content.includes('"tenantCpf":"222.222.222-22"'));
  assert.ok(history[0].content.includes('"tenantRg":"222222 SSP/CE"'));
});