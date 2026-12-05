# Arquitetura

## Visão geral

```mermaid
flowchart LR
  subgraph Browser["Angular 22 SPA (zoneless, signals)"]
    UI["Features lazy-loaded<br/>dashboard · estoque · financeiro · negociações · oficina · clientes · relatórios · config"]
    Core["Core: AuthService, guards, SupabaseService<br/>(fetch com loading/erros), Export, Storage, Notifications"]
    UI --> Core
  end
  Core -- "PostgREST / RPC" --> API
  Core -- "Realtime (WebSocket)" --> RT
  Core -- "Signed URLs" --> ST
  Core -- "functions.invoke" --> EF
  subgraph Supabase
    API["PostgREST + RLS"]
    RT["Realtime<br/>notifications · vehicles · accounts · negotiations"]
    ST["Storage (vehicle-media, documents, company-assets)"]
    EF["Edge Functions (Deno)<br/>invite-user · vehicle-profit · notify-due-accounts"]
    AUTH["Auth (email/senha, Google)"]
    DB[("PostgreSQL<br/>tabelas · views · triggers · RPCs")]
    API --> DB
    RT --> DB
    EF --> DB
    EF --> AUTH
  end
```

### Decisões

- **Regras de negócio no banco**: cálculo de lucro (view), fechamento de venda (trigger), custos de OS, recorrência de contas, auditoria. A UI só exibe e dispara ações; nada crítico depende do cliente.
- **Multi-tenant por `company_id`** com `default current_company_id()`, então o frontend nunca envia a empresa e a RLS impede qualquer valor diferente.
- **Signals + serviços por feature**; estado local nos componentes, sem store global.
- **Zoneless**: tudo que muda fora de eventos de template usa `signal`.
- **Interceptação**: o Supabase usa `fetch`; `SupabaseService` injeta um fetch próprio que controla a barra de carregamento e exibe erros de rede/5xx. Erros de domínio são traduzidos por `friendlyError`.
- **Bundles**: jsPDF, SheetJS e Chart.js são importados dinamicamente (lazy), e cada módulo é uma rota lazy.

## Modelo de dados (ER)

```mermaid
erDiagram
  companies ||--o{ profiles : has
  companies ||--o{ vehicles : owns
  companies ||--o{ customers : has
  vehicles ||--o{ vehicle_photos : has
  vehicles ||--o{ vehicle_damages : has
  vehicles ||--o{ vehicle_documents : has
  vehicles ||--o{ vehicle_costs : accrues
  vehicles ||--o{ vehicle_status_history : logs
  customers ||--o{ customer_interactions : has
  customers ||--o{ negotiations : buys
  vehicles ||--o{ negotiations : sold_in
  profiles ||--o{ negotiations : sells
  negotiations ||--o{ trade_ins : receives
  vehicles ||--o{ trade_ins : "enters stock as"
  negotiations ||--o{ negotiation_timeline : has
  negotiations ||--o{ negotiation_documents : has
  negotiations ||--|| commissions : generates
  vehicles ||--o{ service_orders : repaired_in
  service_orders ||--o{ service_items : has
  service_orders ||--o| vehicle_costs : "completed => cost"
  financial_accounts ||--o{ financial_transactions : "paid => entry"
  financial_transactions ||--o{ bank_statement_lines : reconciled_with
  categories ||--o{ financial_accounts : classifies
  cost_centers ||--o{ financial_accounts : allocates
  companies ||--o{ audit_logs : records
  companies ||--o{ notifications : sends
  companies ||--o{ sales_goals : sets
```

### Fluxo “vender um veículo”

```mermaid
sequenceDiagram
  participant U as Vendedor
  participant UI as Angular
  participant DB as Postgres (triggers)
  U->>UI: Fechar venda
  UI->>DB: UPDATE negotiations SET status='won'
  DB->>DB: vehicles → sold (sold_date, sale_price)
  DB->>DB: commissions + vehicle_costs(comissão, impostos)
  DB->>DB: trade_ins.difference_* (cliente paga / loja devolve)
  DB->>DB: financial_accounts (entrada + parcelas ou devolução)
  DB->>DB: negotiation_timeline + audit_logs
  DB-->>UI: Realtime → dashboard atualiza
```

## Perfis de acesso (RBAC + RLS)

| Recurso | Admin | Gerente | Vendedor | Financeiro | Mecânico |
| --- | :-: | :-: | :-: | :-: | :-: |
| Veículos (ler) | ✔ | ✔ | ✔ | ✔ | ✔ |
| Veículos (criar/editar) | ✔ | ✔ | ✔ | – | – |
| Veículos (excluir) | ✔ | ✔ | – | – | – |
| Fotos e avarias | ✔ | ✔ | ✔ | – | ✔ |
| Custos do veículo | ✔ | ✔ | ler | ✔ | ler |
| Clientes | ✔ | ✔ | ✔ | ler | – |
| Negociações | todas | todas | próprias | ler todas | – |
| Financeiro (contas, caixa, DRE) | ✔ | ✔ | – | ✔ | – |
| Oficina | ✔ | ✔ | ler | ler | ✔ |
| Comissões | todas | todas | próprias | todas | – |
| Empresa, usuários, backup | ✔ | – | – | – | – |
| Auditoria | ✔ | ✔ | – | – | – |

A navegação e os guards usam `core/navigation.ts` (`MODULE_ROLES`); a barreira real de segurança é a RLS em `supabase/migrations/20260101000003_rls_storage.sql`.

## Estrutura de pastas

```
supabase/
  migrations/            schema, funções/triggers/RPCs, RLS + storage + realtime
  functions/             invite-user, vehicle-profit, notify-due-accounts, _shared
  seed.sql               dados de demonstração (opcional)
src/app/
  core/
    guards/              authGuard, guestGuard, roleGuard
    models/              tipos (models.ts) e rótulos pt-BR (labels.ts)
    services/            supabase, auth, theme, toast, loading, confirm, storage, export, notification
    utils/               format (R$, datas, máscaras), validators (CPF/CNPJ/placa), calc (lucro), csv, image
  shared/ui/             DataTable, Modal, Field, CurrencyInput, DateInput (BR), FileUpload, Chart, KpiCard, Badge...
  layout/shell/          sidebar retrátil, breadcrumbs, notificações, Ctrl+K
  features/
    auth/ dashboard/ vehicles/ finance/ negotiations/ workshop/ customers/ reports/ settings/
e2e/                     Playwright (API simulada)
```

## Acessibilidade e UX

Contraste AA nos dois temas, `aria-*` em tabelas, modais (`<dialog>` nativo), abas e menus, foco visível, link “pular para o conteúdo”, navegação por teclado, `prefers-reduced-motion`, marcação de avarias com campos numéricos como alternativa ao arrastar.
