export const LANDLORDS = [
  {
    id: "maria",
    locadorName: "MARIA ENEIDE DA SILVA",
    locadorNationality: "brasileira",
    locadorMaritalStatus: "união estável",
    locadorProfession: "comerciante",
    locadorRg: "2000002120969 SSP/CE",
    locadorCpf: "322.633.763-72",
    locadorAddress: "Avenida Nova Fortaleza, 1391, Planalto Ayrton Senna, Fortaleza/CE, CEP: 61.930-350",
    locadorGender: "female",
  },
  {
    id: "italo",
    locadorName: "ITALO SILVA MESQUITA",
    locadorNationality: "brasileiro",
    locadorMaritalStatus: "solteiro",
    locadorProfession: "empresário",
    locadorRg: "2005010301510 SSP/CE",
    locadorCpf: "030.149.933-01",
    locadorAddress: "Avenida Nova Fortaleza, 1391, Planalto Ayrton Senna, Fortaleza/CE, CEP: 61.930-350",
    locadorGender: "male",
  },
] as const;

export function landlordData(id = "maria") {
  return LANDLORDS.find(landlord => landlord.id === id) ?? LANDLORDS[0];
}

type TenantDocuments = { name?: string | null; cpf?: string | null; rg?: string | null; profession?: string | null };
type DocumentOverrides = { tenantName?: string; tenantCpf?: string; tenantRg?: string; tenantProfession?: string };

// A copy for a different person must never inherit the source person's documents.
export function contractTenantDetails(tenant: TenantDocuments, overrides: DocumentOverrides) {
  const normalized = (name = "") => name.trim().toLocaleLowerCase("pt-BR");
  const samePerson = !overrides.tenantName || normalized(overrides.tenantName) === normalized(tenant.name ?? "");
  const supplied = (value?: string | null) => value?.trim() || undefined;
  return {
    tenantName: overrides.tenantName ?? tenant.name ?? "",
    tenantCpf: supplied(overrides.tenantCpf) ?? (samePerson ? supplied(tenant.cpf) : undefined),
    tenantRg: supplied(overrides.tenantRg) ?? (samePerson ? supplied(tenant.rg) : undefined),
    tenantProfession: supplied(overrides.tenantProfession) ?? (samePerson ? supplied(tenant.profession) : undefined),
  };
}