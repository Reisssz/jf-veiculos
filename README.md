# JF Veículos – Gestão automotiva

Sistema web para revendas de carros e motos: estoque, financeiro, negociações e trocas, oficina, CRM, relatórios e dashboard executivo em tempo real.

**Stack:** Angular 22 (standalone + signals + zoneless) · Supabase (Postgres, Auth, Storage, Realtime, Edge Functions, RLS) · Tailwind CSS 4 · Chart.js · jsPDF · SheetJS · Vitest · Playwright.

## Início rápido (≈ 10 min)

Pré-requisitos: Node 20+ e uma conta gratuita no [Supabase](https://supabase.com).

```bash
npm install

# 1. Crie um projeto no Supabase e copie Settings > API (URL e anon key)
# 2. Edite src/environments/environment.ts com esses valores
# 3. Aplique o banco (escolha uma opção):
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push               # aplica supabase/migrations/*.sql
#   ou cole os 3 arquivos de supabase/migrations no SQL Editor, na ordem

npm start                          # http://localhost:4200
```

1. Abra `/cadastro` e crie a conta: isso cria a **empresa** e o primeiro usuário **Administrador**.
2. (Opcional) Rode `supabase/seed.sql` no SQL Editor para carregar veículos, clientes e contas de demonstração.
3. Em *Authentication > Providers > Email* desative a confirmação de e-mail para testar localmente (ou confirme pelo e-mail).
4. Em *Authentication > URL Configuration* adicione `http://localhost:4200/redefinir-senha` às Redirect URLs.

> Cadastro público cria uma empresa nova por usuário (multi-tenant). Para uma única loja, desative *Allow new users to sign up* no Supabase depois de criar o administrador e use **Configurações > Usuários > Convidar**.

### Edge Functions (convite de usuários e e-mails)

```bash
npx supabase functions deploy invite-user
npx supabase functions deploy vehicle-profit
npx supabase functions deploy notify-due-accounts --no-verify-jwt
npx supabase secrets set RESEND_API_KEY=... MAIL_FROM="JF <no-reply@seudominio.com>" CRON_SECRET=<segredo>
```

Agende `notify-due-accounts` (Dashboard > Edge Functions > Schedule, ou `pg_cron` + `pg_net`) enviando o header `x-cron-secret`.

### Login com Google (opcional)

Habilite o provider no Supabase e defina `enableGoogleLogin: true` em `environment.ts` (ou `ENABLE_GOOGLE_LOGIN=true` no deploy).

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm start` | Dev server |
| `npm run build` | Build de produção (gera `environment.ts` a partir de `SUPABASE_URL`/`SUPABASE_ANON_KEY` se definidos) |
| `npm run test:ci` | Testes unitários (Vitest) |
| `npm run test:db` | Testes do banco: aplica as migrations em um Postgres em memória (PGlite) e valida venda, lucro, triggers e RLS |
| `npm run test:e2e` | E2E Playwright (roda a UI contra uma API Supabase simulada; `npx playwright install chromium` na 1ª vez) |

E2E com backend real: `E2E_EMAIL=... E2E_PASSWORD=... npm run test:e2e`.

## Módulos

| Módulo | Destaques |
| --- | --- |
| **Auth** | Login/cadastro, recuperação de senha, sessão persistente com refresh, guards por perfil, RBAC (Admin, Gerente, Vendedor, Financeiro, Mecânico), auditoria |
| **Dashboard** | 10 KPIs, 4 gráficos (barras, linha, pizza, funil), top veículos/vendedores, atualização em tempo real |
| **Estoque** | Cards e tabela, filtros avançados, alerta > N dias, margem projetada, fotos com compressão e thumbnails, **avarias marcadas sobre a foto**, documentos, custos, histórico de situação, exportação PDF/XLSX/CSV |
| **Financeiro** | Contas a pagar/receber (parcelas e recorrência), entradas/saídas com tags e centros de custo, fluxo de caixa diário/semanal/mensal/anual, DRE, conciliação por CSV |
| **Negociações** | Funil, trocas (veículo entra no estoque), diferença paga/devolvida, comissão automática, linha do tempo, documentos, contrato em PDF |
| **Oficina** | OS por veículo, peças/mão de obra/serviços, NF anexa, custo agregado ao concluir |
| **Clientes** | PF/PJ com CPF/CNPJ validado, origem do lead, histórico, interações e follow-ups |
| **Relatórios** | 7 relatórios (lucro por veículo, consolidado mensal, fluxo de caixa, estoque, negociações, contas, comissões) em PDF com logo, XLSX e CSV |
| **Configurações** | Empresa/logo, comissão e impostos, categorias, centros de custo, metas, usuários, auditoria, backup JSON/XLSX |

### Regras de lucro (por veículo)

- **Custo total** = compra + oficina + documentação + manutenção + preparação + comissão + impostos + outros
- **Lucro bruto** = venda − compra · **Lucro líquido** = venda − custo total · **Margem** = líquido ÷ venda
- Ao mudar a negociação para *vendida*, um trigger no banco: marca o veículo como vendido, calcula comissão e impostos, lança como custo do veículo e gera contas a receber (ou a pagar, se a loja devolver diferença da troca). A view `v_vehicle_financials` recalcula tudo automaticamente.

## Segurança

- RLS em **todas** as tabelas, isolando empresas por `company_id` e restringindo escrita por perfil (coberto por `npm run test:db`: usuário da loja B não lê nem grava na loja A).
- Empresa e perfil vêm de `app_metadata` (somente service role); o cliente não consegue se auto-promover (trigger `guard_profile_update`).
- Storage privado com URLs assinadas e prefixo `company_id/` validado por policy.
- Auditoria (quem, o quê, quando, IP e navegador) via trigger.
- Dados pessoais: CPF ofuscado em listagens e aviso de LGPD no backup.

## Desempenho

- Bundle inicial ≈ 365 kB (≈ 95 kB gzip); `supabase-js`, jsPDF, SheetJS e Chart.js são carregados sob demanda e cada módulo é uma rota lazy.
- Lighthouse (produção, tela de login): desktop **100 / 100** (desempenho / acessibilidade); mobile com throttling padrão varia de 83 a 92 em desempenho e 100 em acessibilidade.

## Deploy

**Supabase:** `supabase db push` + deploy das Edge Functions (acima).

**Vercel / Netlify:** importe o repositório e defina as variáveis `SUPABASE_URL`, `SUPABASE_ANON_KEY` (e `ENABLE_GOOGLE_LOGIN`). `vercel.json` e `netlify.toml` já configuram build, SPA fallback e headers de segurança. Depois do 1º deploy, inclua a URL pública em *Authentication > URL Configuration* (Site URL e Redirect URLs).

## Documentação

- [Arquitetura, ER e perfis de acesso](docs/ARCHITECTURE.md)
- [API: RPCs e Edge Functions](docs/API.md)
- [Checklist de testes manuais](docs/TESTING.md)

## Roadmap

1. WhatsApp Business API (follow-ups e envio de propostas)
2. Integração fiscal (NF-e/NFS-e) e consulta de débitos Detran
3. Open Finance para conciliação automática
4. Integração com portais (Webmotors, OLX, iCarros) para publicação do estoque
5. Landing page pública do estoque (SSR + sitemap)
6. Web Push real com service worker
7. Metas por vendedor e comissionamento escalonado
8. i18n EN/ES (textos já isolados em `core/models/labels.ts`)
