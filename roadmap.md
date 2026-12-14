# Conferência de cobranças
- [ ] Adicionar fotos no assistente, leitura de documentos e cadastro com conferência, sem guardar as fotos no navegador.
- [x] Finalizar a calculadora no perfil e nas cobranças do inquilino; simulação conferida no navegador.
- [x] Adicionar Italo como opção de locador no contrato e na geração pelo assistente; PDF baixado e conferido.
- [x] Corrigir a preservação de CPF e RG informados para contratos pelo assistente; geração e revisão de PDF testadas com documentos fictícios, sem alterar cadastros.
- [x] Unificar prazo e totais em dashboard, Hoje, calendário, financeiro, perfis, relatórios e alertas.
- [x] Corrigir sugestões, consultas e exportações de atraso do assistente.
- [x] Verificar cálculos, páginas reais e preservação dos pagamentos quitados.

## Cobertura da regra
- Dashboard/Painel do mês/PDF: separar atraso de valores no prazo e manter competência distinta da data de recebimento; código lido, totais testados e páginas abertas.
- Hoje: atraso, pontualidade e mensagem usam prazo do ciclo; código lido e página aberta.
- Calendário: só pendentes por padrão, classificação comum e deduplicação; código lido e página aberta. Geração mensal existente mantida.
- Financeiro/Recibos: filtros corrigidos e lista quitada separada; código lido e páginas abertas.
- Perfis/grade mensal/registrar pagamento: cobrança separada de quitação e multa respeita tolerância; código lido, perfil aberto, cálculos testados sem registrar pagamento real.
- Inquilinos/Imóveis/Ex-inquilinos: lista usa atraso comum, imóveis só agrupam cadastros e ex-inquilinos preservam histórico; código lido, lista ativa aberta.
- Inadimplência/Alertas/BotBell: atraso somente após prazo, sem órfãos/inativos/duplicatas; código lido e páginas abertas. BotBell consulta sugestões a cada minuto.
- Relatórios/CSV/backup/PDF: recebimentos quitados preservados, inadimplência ativa comum; código lido, página aberta e cálculos testados. Arquivos não baixados nesta conferência.
- Assistente: resumo, inadimplência, exportação e mensagem corrigidos sem reclassificar registros por uma consulta; código lido e função publicada. Conversa com IA não executada.
- Parser de pagamentos, recibos, contratos e agenda: código lido; parser usa competência, recibos não calculam inadimplência e agenda trata tarefas, não aluguéis; sem alteração.
- Banco: catálogo consultado; somente função de atualização de timestamp, sem função de cobrança nem agenda cron instalada.
- Limitação visual já identificada: navegação fixa provoca corte da página no celular; fora da correção financeira.
