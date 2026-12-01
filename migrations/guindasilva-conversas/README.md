# Importação da guia Conversas — Guindasilva → PES Metal

Origem funcional: GuindaSilva/Guindasilva, apps/preview/index.ts (01/12/2026).
Base do destino: pesmetalsite/Pesmetal-site (platform/apps/admin).

ATENÇÃO: Este PR é somente uma área de staging na Consecom. NÃO está implantado na produção da PES Metal. A integração GitHub da conta oficial negou criação de branch e alterações (403). Mesclar este PR na Consecom não publica no painel atual.

## Arquivos e seus destinos

- ConversaInspector.tsx → platform/apps/admin/src/components/ConversaInspector.tsx
- conversas.page.tsx → platform/apps/admin/src/app/conversas/page.tsx
- orcamentos.page.tsx → platform/apps/admin/src/app/orcamentos/page.tsx
- globals.css → platform/apps/admin/src/app/globals.css

Os três arquivos completos foram derivados da cópia mais recente lida da PES Metal na conversa. Compare sempre com o commit atual antes de sobrepor.

## Portabilidade funcional

- Três abas no painel direito: Orçamentos (padrão), Agenda, Detalhes.
- Cartões de orçamentos do cliente: número, status, valor, data, abrir editor, PDF autenticado e envio pelo WhatsApp.
- Criação de orçamento já vinculada à conversa e ao cliente.
- Agendamentos por contact_id, cadastro e edição de compromissos sem sair do chat.
- Edição dos dados do cliente existente, com nome, contatos e endereço.
- Atribuição Meta (origem da campanha, anúncios e UTMs) preservada na aba Detalhes.
- Responsividade com painel direito visível em telas menores.
- Inbox, filtros, anexos, assumir humano, finalizar e número WhatsApp de origem preservados.

## Diferenças necessárias

- Não copiar reservas de frota, calendário de locações ou financeiro da Guindasilva.
- A PES Metal não tem campo de pagamento equivalente. Há somente ação para marcar orçamento ACEITO; isto NÃO marca como pago.
- O botão de editar cliente exige contact_id associado à conversa, evitando vínculo artificial ou cadastro duplicado.

## Endpoints do próprio sistema PES Metal

- GET /quotes com conversation_id ou contact_id
- POST /quotes/:id/send
- GET /quotes/:id/pdf e PUT /quotes/:id
- GET/POST /appointments e PUT /appointments/:id
- GET/PUT /contacts/:id

## Checklist antes de ir para produção

1. Recuperar permissão de escrita da conta GitHub oficial e criar branch a partir do main atual.
2. Comparar os arquivos com a branch oficial antes de aplicar e executar testes de TypeScript/build.
3. Conferir abas, scroll independente e painel direito em desktop/tablet/mobile.
4. Trocar entre dois contatos e verificar que os dados da pessoa anterior não aparecem.
5. Testar criação, visualização, PDF, edição e envio de orçamento com dados de teste.
6. Testar novo compromisso, edição e reflexo na Agenda.
7. Testar edição dos dados do contato.
8. Confirmar que envio de WhatsApp não mudou o número de origem.
9. Publicar primeiro uma preview, validar, então publicar em produção.

Nenhum deploy foi realizado por este PR.
