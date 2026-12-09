type Message = { role: "user" | "assistant"; content: string; toolTrace?: { name: string; args?: { tenantId?: string; contractId?: string }; result?: { __action?: string; contractData?: unknown } }[] };

// Keep the contract payload in subsequent turns; natural-language replies alone lose identity fields.
export function assistantHistory(messages: Message[]) {
  return messages.map(message => {
    const contracts = (message.toolTrace ?? [])
      .filter(trace => trace.result?.__action === "download_contract_pdf")
      .map(trace => ({ tenantId: trace.args?.tenantId, contractId: trace.args?.contractId, contractData: trace.result?.contractData }));
    return {
      role: message.role,
      content: message.content + (contracts.length ? `\nDados dos contratos preparados nesta mensagem (preservar nas próximas cópias): ${JSON.stringify(contracts)}` : ""),
    };
  });
}