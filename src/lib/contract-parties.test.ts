import { test } from "node:test";
import { strict as assert } from "node:assert";
import { landlordData, contractTenantDetails } from "./contract-parties";

test("Italo's landlord option contains the supplied identity and address", () => {
  assert.deepEqual(landlordData("italo"), {
    id: "italo", locadorName: "ITALO SILVA MESQUITA", locadorNationality: "brasileiro",
    locadorMaritalStatus: "solteiro", locadorProfession: "empresário", locadorRg: "2005010301510 SSP/CE",
    locadorCpf: "030.149.933-01", locadorGender: "male",
    locadorAddress: "Avenida Nova Fortaleza, 1391, Planalto Ayrton Senna, Fortaleza/CE, CEP: 61.930-350",
  });
});
test("the original landlord remains the default", () => {
  assert.equal(landlordData().locadorName, "MARIA ENEIDE DA SILVA");
});
const source = { name: "Pessoa de origem", cpf: "111.111.111-11", rg: "111111 SSP/CE" };
test("supplied CPF and RG override the source identity", () => {
  const result = contractTenantDetails(source, { tenantName: "Yana", tenantCpf: "222.222.222-22", tenantRg: "222222 SSP/CE" });
  assert.equal(result.tenantCpf, "222.222.222-22");
  assert.equal(result.tenantRg, "222222 SSP/CE");
});
test("the same tenant retains saved CPF and RG", () => {
  const result = contractTenantDetails(source, {});
  assert.equal(result.tenantCpf, source.cpf);
  assert.equal(result.tenantRg, source.rg);
});
test("a new person's copy never inherits someone else's documents", () => {
  const result = contractTenantDetails(source, { tenantName: "Yana" });
  assert.equal(result.tenantCpf, undefined);
  assert.equal(result.tenantRg, undefined);
});