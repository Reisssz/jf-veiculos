# API

Todas as chamadas usam o JWT do usuário; a RLS é sempre aplicada (exceto onde indicado).

## RPCs (Postgres)

### `dashboard_kpis(p_month date default <mês atual>) → jsonb`
KPIs do mês escolhido e séries dos últimos 12 meses.

```jsonc
{
  "stock_count": 12, "stock_asking_value": 640000, "stock_equity": 520000,
  "sold_month": 4, "revenue_month": 238000,
  "vehicle_profit_month": 41000, "operating_expenses_month": 12000, "net_profit_month": 29000,
  "avg_ticket": 59500, "avg_turnover_days": 41,
  "payable_due": 8300, "receivable_due": 21000, "payable_overdue_count": 1, "receivable_overdue_count": 2,
  "stock_by_status": [{ "status": "available", "count": 8 }],
  "revenue_by_month": [{ "month": "2026-12", "revenue": 0, "profit": 0, "units": 0 }],
  "top_vehicles": [{ "id": "…", "label": "Corolla ABC1D23", "net_profit": 14000, "margin_pct": 12.5 }],
  "top_sellers": [{ "seller_id": "…", "name": "Ana", "units": 4, "revenue": 238000 }],
  "funnel": [{ "stage": "lead", "count": 40 }, "…"]
}
```
`stock_equity` soma o custo total (compra + custos) de veículos disponíveis, reservados e em preparação (consignação não entra).
`net_profit_month` = lucro líquido dos veículos vendidos − despesas operacionais do mês.

### `dre(p_from date, p_to date) → jsonb`
Receita de vendas, CMV (compra), lucro bruto, custos por categoria dos veículos vendidos, despesas operacionais por centro de custo (grupo `operating`), lucro líquido e margem.

### `cash_flow(p_from date, p_to date, p_period text = 'day') → table(period, income, expense, balance)`
`p_period`: `day | week | month | year`. Usa `financial_transactions`.

### `generate_alerts() → int`
Cria notificações (idempotentes por `dedupe_key`) para contas vencidas/a vencer, IPVA/licenciamento, estoque parado e meta atingida. Retorna quantas foram criadas. O app chama no login e a cada 30 min.

## Views

### `v_vehicle_financials`
Colunas de `vehicles` + custos por categoria (`workshop_cost`, …), `costs_total`, `total_cost`, `invested_cost`, `gross_profit`, `net_profit`, `margin_pct`, `projected_profit`, `projected_margin_pct`, `days_in_stock`, `cover_thumb_path`, `cover_path`. Usa `security_invoker`, portanto respeita a RLS do chamador.

## Triggers relevantes

| Trigger | Efeito |
| --- | --- |
| `negotiations_after` | `status → won`: vende o veículo, cria comissão, custos (comissão/impostos), contas a receber/pagar e diferença da troca; `won → canceled/lost`: reverte |
| `service_orders_sync` / `service_items_sync` | Soma itens na OS e, ao concluir, gera custo `workshop` do veículo |
| `financial_accounts_after` | Ao pagar: cria lançamento no caixa, (opcional) custo do veículo e a próxima ocorrência se recorrente |
| `vehicles_before` / `log_vehicle_status` | `sold_date` automático e histórico de situação |
| `audit_row` | Grava `audit_logs` com usuário, IP e user-agent |
| `handle_new_user` | Cria empresa + admin no cadastro, ou usa `app_metadata` (convite) |

## Edge Functions

### `POST /functions/v1/invite-user`
Admin cria usuário na própria empresa e dispara e-mail para definir senha.

```json
{ "email": "joao@loja.com", "full_name": "João", "role": "seller", "redirect_to": "https://app/redefinir-senha" }
```
Respostas: `200 { "ok": true }`, `401` não autenticado, `403` não é admin, `400` validação.

### `GET|POST /functions/v1/vehicle-profit?vehicle_id=<uuid>`
Detalhamento autoritativo de lucro (realizado se vendido, projetado caso contrário).

```json
{ "vehicle_id": "…", "basis": "projected", "revenue": 52000, "purchase_price": 40000,
  "costs": { "workshop": 1000, "documentation": 300, "maintenance": 0, "preparation": 700, "commission": 0, "tax": 0, "other": 0 },
  "total_cost": 42000, "gross_profit": 12000, "net_profit": 10000, "margin_pct": 19.23, "days_in_stock": 20 }
```

### `POST /functions/v1/notify-due-accounts`
Resumo por e-mail (Resend) de contas vencidas ou que vencem em 3 dias para admin/financeiro de cada empresa. Requer header `x-cron-secret` e os secrets `RESEND_API_KEY`, `MAIL_FROM`, `CRON_SECRET`. Usa service role (não passa por RLS).

## Storage

| Bucket | Acesso | Caminho |
| --- | --- | --- |
| `vehicle-media` | privado (URL assinada) | `{company_id}/{vehicle_id}/{uuid}.jpg` e `_thumb.jpg` |
| `documents` | privado | `{company_id}/vehicles|negotiations|service-orders/…` |
| `company-assets` | leitura pública | `{company_id}/logo-*.png` |
