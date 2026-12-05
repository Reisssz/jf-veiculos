-- JF Veículos: core schema (multi-tenant by company_id)

-- ---------- enums ----------
create type public.app_role as enum ('admin','manager','seller','finance','mechanic');
create type public.vehicle_type as enum ('car','motorcycle');
create type public.vehicle_condition as enum ('new','semi_new','used');
create type public.vehicle_status as enum ('available','sold','in_preparation','reserved','consignment');
create type public.fuel_type as enum ('gasoline','ethanol','flex','diesel','electric','hybrid','gnv');
create type public.transmission_type as enum ('manual','automatic','cvt','automated');
create type public.vehicle_cost_category as enum ('workshop','documentation','maintenance','preparation','commission','tax','other');
create type public.damage_severity as enum ('minor','moderate','severe');
create type public.document_type as enum ('crlv','inspection_report','invoice','contract','receipt','other');
create type public.person_type as enum ('individual','company');
create type public.lead_source as enum ('referral','social_media','website','walk_in','other');
create type public.interaction_type as enum ('call','whatsapp','email','visit','note','task');
create type public.negotiation_status as enum ('lead','visit','proposal','negotiating','won','lost','canceled');
create type public.payment_method as enum ('pix','cash','card','boleto','financing','transfer');
create type public.account_kind as enum ('payable','receivable');
create type public.account_status as enum ('pending','paid','canceled');
create type public.recurrence_type as enum ('none','weekly','monthly','yearly');
create type public.tx_kind as enum ('income','expense');
create type public.os_status as enum ('open','in_progress','completed','canceled');
create type public.service_item_kind as enum ('part','labor','external');
create type public.commission_status as enum ('pending','paid');
create type public.tradein_direction as enum ('customer_pays','store_pays','none');
create type public.notification_kind as enum ('account_due','account_overdue','document_expiring','stale_stock','goal_reached','info');

-- ---------- tenancy ----------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text,
  cnpj text,
  phone text,
  email text,
  address text,
  city text,
  state text,
  logo_url text,
  default_commission_pct numeric(5,2) not null default 2.00 check (default_commission_pct between 0 and 100),
  tax_pct numeric(5,2) not null default 0 check (tax_pct between 0 and 100),
  stale_stock_days int not null default 60 check (stale_stock_days > 0),
  document_alert_days int not null default 30 check (document_alert_days > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  full_name text not null,
  role public.app_role not null default 'seller',
  phone text,
  avatar_url text,
  commission_pct numeric(5,2) check (commission_pct between 0 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_company_idx on public.profiles (company_id);

-- ---------- RLS helpers ----------
create function public.current_company_id() returns uuid
language sql stable security definer set search_path = public as $$
  select company_id from public.profiles where id = auth.uid() and active
$$;

create function public.current_user_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create function public.has_role(roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.current_user_role()::text = any (roles), false)
$$;

-- ---------- finance dictionaries ----------
create table public.cost_centers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  code text not null,
  name text not null,
  dre_group text not null default 'operating' check (dre_group in ('vehicle','operating')),
  unique (company_id, code)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  name text not null,
  kind public.tx_kind not null,
  color text not null default '#64748b',
  unique (company_id, name, kind)
);

-- ---------- customers / CRM ----------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  person_type public.person_type not null default 'individual',
  name text not null,
  document text,
  email text,
  phone text,
  zip_code text,
  street text,
  street_number text,
  district text,
  city text,
  state text,
  lead_source public.lead_source not null default 'walk_in',
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_company_name_idx on public.customers (company_id, lower(name));
create unique index customers_document_uq on public.customers (company_id, document) where document is not null and document <> '';

create table public.customer_interactions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  type public.interaction_type not null default 'note',
  description text not null,
  due_date date,
  done boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index customer_interactions_customer_idx on public.customer_interactions (customer_id, created_at desc);
create index customer_interactions_tasks_idx on public.customer_interactions (company_id, due_date) where due_date is not null and not done;

-- ---------- vehicles ----------
create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  type public.vehicle_type not null default 'car',
  brand text not null,
  model text not null,
  version text,
  year_manufacture int check (year_manufacture between 1900 and 2100),
  year_model int check (year_model between 1900 and 2100),
  plate text,
  chassis text,
  renavam text,
  color text,
  fuel public.fuel_type,
  transmission public.transmission_type,
  mileage int not null default 0 check (mileage >= 0),
  condition public.vehicle_condition not null default 'used',
  status public.vehicle_status not null default 'available',
  purchase_price numeric(14,2) not null default 0 check (purchase_price >= 0),
  asking_price numeric(14,2) not null default 0 check (asking_price >= 0),
  sale_price numeric(14,2) check (sale_price >= 0),
  entry_date date not null default current_date,
  sold_date date,
  supplier text,
  notes text,
  ipva_due_date date,
  licensing_due_date date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index vehicles_company_status_idx on public.vehicles (company_id, status);
create index vehicles_company_entry_idx on public.vehicles (company_id, entry_date);
create index vehicles_company_sold_idx on public.vehicles (company_id, sold_date) where sold_date is not null;
create index vehicles_search_idx on public.vehicles (company_id, lower(brand), lower(model));
create unique index vehicles_plate_uq on public.vehicles (company_id, upper(plate)) where plate is not null and plate <> '';
create unique index vehicles_chassis_uq on public.vehicles (company_id, upper(chassis)) where chassis is not null and chassis <> '';

create table public.vehicle_photos (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  storage_path text not null,
  thumb_path text not null,
  is_cover boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index vehicle_photos_vehicle_idx on public.vehicle_photos (vehicle_id, position);

-- Damage markers: x/y/w/h are percentages of the photo area
create table public.vehicle_damages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  photo_id uuid references public.vehicle_photos (id) on delete cascade,
  storage_path text,
  thumb_path text,
  description text not null,
  severity public.damage_severity not null default 'minor',
  x_pct numeric(5,2) check (x_pct between 0 and 100),
  y_pct numeric(5,2) check (y_pct between 0 and 100),
  w_pct numeric(5,2) check (w_pct between 0 and 100),
  h_pct numeric(5,2) check (h_pct between 0 and 100),
  repair_estimate numeric(14,2) not null default 0 check (repair_estimate >= 0),
  repaired boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index vehicle_damages_vehicle_idx on public.vehicle_damages (vehicle_id);

create table public.vehicle_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  doc_type public.document_type not null default 'other',
  name text not null,
  storage_path text not null,
  expires_on date,
  created_at timestamptz not null default now()
);
create index vehicle_documents_vehicle_idx on public.vehicle_documents (vehicle_id);

create table public.vehicle_status_history (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  from_status public.vehicle_status,
  to_status public.vehicle_status not null,
  changed_by uuid default auth.uid(),
  note text,
  created_at timestamptz not null default now()
);
create index vehicle_status_history_vehicle_idx on public.vehicle_status_history (vehicle_id, created_at desc);

-- ---------- negotiations ----------
create table public.negotiations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  number bigint generated always as identity,
  customer_id uuid not null references public.customers (id) on delete restrict,
  vehicle_id uuid not null references public.vehicles (id) on delete restrict,
  seller_id uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  status public.negotiation_status not null default 'lead',
  sale_price numeric(14,2) not null default 0 check (sale_price >= 0),
  down_payment numeric(14,2) not null default 0 check (down_payment >= 0),
  payment_method public.payment_method not null default 'pix',
  installments int not null default 1 check (installments between 1 and 120),
  first_due_date date,
  commission_pct numeric(5,2) check (commission_pct between 0 and 100),
  tax_pct numeric(5,2) check (tax_pct between 0 and 100),
  notes text,
  lost_reason text,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index negotiations_company_status_idx on public.negotiations (company_id, status);
create index negotiations_vehicle_idx on public.negotiations (vehicle_id);
create index negotiations_customer_idx on public.negotiations (customer_id);
create index negotiations_seller_idx on public.negotiations (seller_id, closed_at);

-- Vehicle received as part of payment; the vehicle itself lives in public.vehicles
create table public.trade_ins (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  negotiation_id uuid not null references public.negotiations (id) on delete cascade,
  vehicle_id uuid not null references public.vehicles (id) on delete restrict,
  assigned_value numeric(14,2) not null check (assigned_value >= 0),
  difference_direction public.tradein_direction not null default 'none',
  difference_amount numeric(14,2) not null default 0,
  created_at timestamptz not null default now(),
  unique (negotiation_id, vehicle_id)
);

create table public.negotiation_timeline (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  negotiation_id uuid not null references public.negotiations (id) on delete cascade,
  event_type text not null default 'note',
  description text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index negotiation_timeline_idx on public.negotiation_timeline (negotiation_id, created_at desc);

create table public.negotiation_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  negotiation_id uuid not null references public.negotiations (id) on delete cascade,
  name text not null,
  storage_path text not null,
  created_at timestamptz not null default now()
);
create index negotiation_documents_idx on public.negotiation_documents (negotiation_id);

create table public.commissions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  negotiation_id uuid not null unique references public.negotiations (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete restrict,
  base_amount numeric(14,2) not null,
  pct numeric(5,2) not null,
  amount numeric(14,2) not null,
  status public.commission_status not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index commissions_seller_idx on public.commissions (company_id, seller_id, created_at);

create table public.sales_goals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  seller_id uuid references public.profiles (id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date),
  target_amount numeric(14,2) not null default 0 check (target_amount >= 0),
  target_units int not null default 0 check (target_units >= 0)
);
create unique index sales_goals_uq on public.sales_goals (company_id, coalesce(seller_id, '00000000-0000-0000-0000-000000000000'::uuid), month);

-- ---------- workshop ----------
create table public.service_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  number bigint generated always as identity,
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  mechanic_id uuid references public.profiles (id) on delete set null,
  description text not null,
  status public.os_status not null default 'open',
  total_cost numeric(14,2) not null default 0,
  opened_at date not null default current_date,
  completed_at date,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index service_orders_company_status_idx on public.service_orders (company_id, status);
create index service_orders_vehicle_idx on public.service_orders (vehicle_id);

create table public.service_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  service_order_id uuid not null references public.service_orders (id) on delete cascade,
  kind public.service_item_kind not null default 'part',
  description text not null,
  quantity numeric(10,2) not null default 1 check (quantity > 0),
  unit_cost numeric(14,2) not null default 0 check (unit_cost >= 0),
  total numeric(14,2) generated always as (round(quantity * unit_cost, 2)) stored,
  invoice_path text,
  created_at timestamptz not null default now()
);
create index service_items_order_idx on public.service_items (service_order_id);

-- ---------- finance ----------
create table public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  kind public.account_kind not null,
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  due_date date not null,
  status public.account_status not null default 'pending',
  paid_at timestamptz,
  paid_amount numeric(14,2),
  payment_method public.payment_method,
  category_id uuid references public.categories (id) on delete set null,
  cost_center_id uuid references public.cost_centers (id) on delete set null,
  vehicle_id uuid references public.vehicles (id) on delete set null,
  negotiation_id uuid references public.negotiations (id) on delete set null,
  customer_id uuid references public.customers (id) on delete set null,
  vehicle_cost_category public.vehicle_cost_category,
  supplier text,
  recurrence public.recurrence_type not null default 'none',
  installment_no int,
  installments_total int,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index financial_accounts_due_idx on public.financial_accounts (company_id, kind, status, due_date);
create index financial_accounts_negotiation_idx on public.financial_accounts (negotiation_id);

create table public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  kind public.tx_kind not null,
  amount numeric(14,2) not null check (amount > 0),
  occurred_on date not null default current_date,
  description text not null,
  payment_method public.payment_method,
  category_id uuid references public.categories (id) on delete set null,
  cost_center_id uuid references public.cost_centers (id) on delete set null,
  account_id uuid references public.financial_accounts (id) on delete set null,
  vehicle_id uuid references public.vehicles (id) on delete set null,
  negotiation_id uuid references public.negotiations (id) on delete set null,
  vehicle_cost_category public.vehicle_cost_category,
  tags text[] not null default '{}',
  reconciled boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index financial_transactions_date_idx on public.financial_transactions (company_id, occurred_on);
create index financial_transactions_vehicle_idx on public.financial_transactions (vehicle_id);

create table public.bank_statement_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  line_date date not null,
  description text not null,
  amount numeric(14,2) not null,
  hash text not null,
  matched_transaction_id uuid references public.financial_transactions (id) on delete set null,
  imported_at timestamptz not null default now(),
  unique (company_id, hash)
);
create index bank_statement_lines_date_idx on public.bank_statement_lines (company_id, line_date);

-- Costs attached to a vehicle (workshop, docs, commission, taxes, ...)
create table public.vehicle_costs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies (id) on delete cascade,
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  category public.vehicle_cost_category not null default 'other',
  description text not null,
  amount numeric(14,2) not null check (amount >= 0),
  incurred_on date not null default current_date,
  service_order_id uuid references public.service_orders (id) on delete cascade,
  negotiation_id uuid references public.negotiations (id) on delete cascade,
  transaction_id uuid references public.financial_transactions (id) on delete cascade,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index vehicle_costs_vehicle_idx on public.vehicle_costs (vehicle_id);
create unique index vehicle_costs_os_uq on public.vehicle_costs (service_order_id) where service_order_id is not null;
create unique index vehicle_costs_neg_uq on public.vehicle_costs (negotiation_id, category) where negotiation_id is not null;
create unique index vehicle_costs_tx_uq on public.vehicle_costs (transaction_id) where transaction_id is not null;

-- ---------- audit / notifications ----------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  company_id uuid references public.companies (id) on delete cascade,
  user_id uuid,
  table_name text not null,
  record_id text,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index audit_logs_company_idx on public.audit_logs (company_id, created_at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  target_roles text[],
  kind public.notification_kind not null default 'info',
  title text not null,
  body text,
  link text,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, dedupe_key)
);
create index notifications_company_idx on public.notifications (company_id, created_at desc);
