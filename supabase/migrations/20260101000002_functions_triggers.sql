-- JF Veículos: triggers, views and RPCs

-- ---------- generic ----------
create function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['companies','profiles','customers','vehicles','negotiations','service_orders','financial_accounts'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

-- Audit: who, what, when and from where (IP/UA read from PostgREST headers)
create function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_headers json;
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_headers := null;
  end;
  insert into public.audit_logs (company_id, user_id, table_name, record_id, action, old_data, new_data, ip_address, user_agent)
  values (
    nullif(coalesce(v_row ->> 'company_id', case when tg_table_name = 'companies' then v_row ->> 'id' end), '')::uuid,
    auth.uid(),
    tg_table_name,
    v_row ->> 'id',
    tg_op,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end,
    split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1),
    v_headers ->> 'user-agent'
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['companies','profiles','customers','vehicles','negotiations','trade_ins','commissions',
                           'service_orders','financial_accounts','financial_transactions','vehicle_costs','sales_goals'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', t || '_audit', t);
  end loop;
end $$;

-- ---------- onboarding ----------
create function public.seed_company_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.cost_centers (company_id, code, name, dre_group) values
    (new.id, 'acquisition', 'Aquisição', 'vehicle'),
    (new.id, 'preparation', 'Preparação', 'vehicle'),
    (new.id, 'documentation', 'Documentação', 'vehicle'),
    (new.id, 'workshop', 'Oficina', 'vehicle'),
    (new.id, 'marketing', 'Marketing', 'operating'),
    (new.id, 'operational', 'Operacional', 'operating');
  insert into public.categories (company_id, name, kind, color) values
    (new.id, 'Venda de veículo', 'income', '#16a34a'),
    (new.id, 'Entrada de troca', 'income', '#0ea5e9'),
    (new.id, 'Financiamento', 'income', '#6366f1'),
    (new.id, 'Outras receitas', 'income', '#14b8a6'),
    (new.id, 'Compra de veículo', 'expense', '#ef4444'),
    (new.id, 'Peças e oficina', 'expense', '#f97316'),
    (new.id, 'Documentação', 'expense', '#eab308'),
    (new.id, 'Comissões', 'expense', '#a855f7'),
    (new.id, 'Marketing', 'expense', '#ec4899'),
    (new.id, 'Aluguel', 'expense', '#64748b'),
    (new.id, 'Salários', 'expense', '#0f766e'),
    (new.id, 'Impostos', 'expense', '#b91c1c'),
    (new.id, 'Despesas fixas', 'expense', '#475569'),
    (new.id, 'Outras despesas', 'expense', '#94a3b8');
  return new;
end $$;

create trigger companies_seed after insert on public.companies
for each row execute function public.seed_company_defaults();

-- Company/role come from app_metadata (server-only); client-side metadata is never trusted
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid;
  v_role public.app_role;
begin
  if new.raw_app_meta_data ? 'company_id' then
    v_company := (new.raw_app_meta_data ->> 'company_id')::uuid;
    v_role := coalesce(new.raw_app_meta_data ->> 'role', 'seller')::public.app_role;
  else
    insert into public.companies (name)
    values (coalesce(nullif(trim(new.raw_user_meta_data ->> 'company_name'), ''), 'Minha Revenda'))
    returning id into v_company;
    v_role := 'admin';
  end if;

  insert into public.profiles (id, company_id, full_name, role)
  values (new.id, v_company, coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)), v_role);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Prevents self-promotion: only admins can change role, company or active flag
create function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.role is distinct from old.role or new.company_id is distinct from old.company_id or new.active is distinct from old.active)
     and not public.has_role(array['admin']) then
    raise exception 'Apenas administradores podem alterar perfil de acesso.' using errcode = '42501';
  end if;
  if new.company_id is distinct from old.company_id then
    raise exception 'Não é permitido trocar de empresa.' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger profiles_guard before update on public.profiles
for each row execute function public.guard_profile_update();

-- ---------- vehicles ----------
create function public.vehicles_before() returns trigger
language plpgsql as $$
begin
  if new.status = 'sold' then
    new.sold_date := coalesce(new.sold_date, current_date);
  else
    new.sold_date := null;
  end if;
  return new;
end $$;

create trigger vehicles_before before insert or update on public.vehicles
for each row execute function public.vehicles_before();

create function public.log_vehicle_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.vehicle_status_history (company_id, vehicle_id, from_status, to_status)
    values (new.company_id, new.id, null, new.status);
  elsif new.status is distinct from old.status then
    insert into public.vehicle_status_history (company_id, vehicle_id, from_status, to_status)
    values (new.company_id, new.id, old.status, new.status);
  end if;
  return null;
end $$;

create trigger vehicles_status_log after insert or update on public.vehicles
for each row execute function public.log_vehicle_status();

-- Financial view of each vehicle (security_invoker keeps RLS of the caller)
create view public.v_vehicle_financials with (security_invoker = true) as
select
  t.*,
  t.purchase_price + t.costs_total as total_cost,
  t.workshop_cost + t.documentation_cost + t.maintenance_cost + t.preparation_cost + t.other_cost as invested_cost,
  case when t.status = 'sold' then t.sale_price - t.purchase_price end as gross_profit,
  case when t.status = 'sold' then t.sale_price - t.purchase_price - t.costs_total end as net_profit,
  case when t.status = 'sold' and coalesce(t.sale_price, 0) > 0
       then round((t.sale_price - t.purchase_price - t.costs_total) / t.sale_price * 100, 2) end as margin_pct,
  t.asking_price - (t.purchase_price + t.costs_total) as projected_profit,
  case when t.asking_price > 0
       then round((t.asking_price - (t.purchase_price + t.costs_total)) / t.asking_price * 100, 2) end as projected_margin_pct,
  coalesce(t.sold_date, current_date) - t.entry_date as days_in_stock
from (
  select
    v.*,
    coalesce(c.workshop, 0) as workshop_cost,
    coalesce(c.documentation, 0) as documentation_cost,
    coalesce(c.maintenance, 0) as maintenance_cost,
    coalesce(c.preparation, 0) as preparation_cost,
    coalesce(c.commission, 0) as commission_cost,
    coalesce(c.tax, 0) as tax_cost,
    coalesce(c.other, 0) as other_cost,
    coalesce(c.total, 0) as costs_total,
    ph.thumb_path as cover_thumb_path,
    ph.storage_path as cover_path
  from public.vehicles v
  left join lateral (
    select
      sum(amount) filter (where category = 'workshop') as workshop,
      sum(amount) filter (where category = 'documentation') as documentation,
      sum(amount) filter (where category = 'maintenance') as maintenance,
      sum(amount) filter (where category = 'preparation') as preparation,
      sum(amount) filter (where category = 'commission') as commission,
      sum(amount) filter (where category = 'tax') as tax,
      sum(amount) filter (where category = 'other') as other,
      sum(amount) as total
    from public.vehicle_costs where vehicle_id = v.id
  ) c on true
  left join lateral (
    select p.thumb_path, p.storage_path from public.vehicle_photos p
    where p.vehicle_id = v.id order by p.is_cover desc, p.position, p.created_at limit 1
  ) ph on true
) t;

-- ---------- negotiations ----------
create function public.negotiations_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.companies;
begin
  select * into c from public.companies where id = new.company_id;
  if new.commission_pct is null then
    new.commission_pct := coalesce((select commission_pct from public.profiles where id = new.seller_id), c.default_commission_pct);
  end if;
  if new.tax_pct is null then
    new.tax_pct := c.tax_pct;
  end if;
  if new.status in ('won','lost','canceled') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.closed_at := now();
  elsif new.status not in ('won','lost','canceled') then
    new.closed_at := null;
  end if;
  return new;
end $$;

create trigger negotiations_before before insert or update on public.negotiations
for each row execute function public.negotiations_before();

create function public.negotiations_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_trade numeric;
  v_cash numeric;
  v_down numeric;
  v_rest numeric;
  v_n int;
  v_each numeric;
  v_comm numeric;
  v_tax numeric;
  v_label text;
  v_cat uuid;
  v_cc uuid;
  v_won boolean := new.status = 'won' and (tg_op = 'INSERT' or old.status is distinct from 'won');
  i int;
begin
  if tg_op = 'INSERT' then
    insert into public.negotiation_timeline (company_id, negotiation_id, event_type, description)
    values (new.company_id, new.id, 'created', 'Negociação criada');
  elsif new.status is distinct from old.status then
    insert into public.negotiation_timeline (company_id, negotiation_id, event_type, description)
    values (new.company_id, new.id, 'status', format('Status alterado de %s para %s', old.status, new.status));
  end if;

  if v_won then
    select coalesce(sum(assigned_value), 0) into v_trade from public.trade_ins where negotiation_id = new.id;
    v_cash := new.sale_price - v_trade;

    update public.vehicles set status = 'sold', sale_price = new.sale_price, sold_date = current_date
    where id = new.vehicle_id;

    v_comm := round(new.sale_price * new.commission_pct / 100, 2);
    v_tax := round(new.sale_price * new.tax_pct / 100, 2);

    insert into public.commissions (company_id, negotiation_id, seller_id, base_amount, pct, amount)
    values (new.company_id, new.id, new.seller_id, new.sale_price, new.commission_pct, v_comm)
    on conflict (negotiation_id) do update set base_amount = excluded.base_amount, pct = excluded.pct, amount = excluded.amount;

    insert into public.vehicle_costs (company_id, vehicle_id, category, description, amount, negotiation_id)
    values (new.company_id, new.vehicle_id, 'commission', 'Comissão do vendedor', v_comm, new.id)
    on conflict (negotiation_id, category) where negotiation_id is not null do update set amount = excluded.amount;

    if v_tax > 0 then
      insert into public.vehicle_costs (company_id, vehicle_id, category, description, amount, negotiation_id)
      values (new.company_id, new.vehicle_id, 'tax', 'Impostos sobre a venda', v_tax, new.id)
      on conflict (negotiation_id, category) where negotiation_id is not null do update set amount = excluded.amount;
    end if;

    update public.trade_ins set
      difference_amount = abs(v_cash),
      difference_direction = case when v_cash > 0 then 'customer_pays'::public.tradein_direction
                                  when v_cash < 0 then 'store_pays'::public.tradein_direction
                                  else 'none'::public.tradein_direction end
    where negotiation_id = new.id;

    if not exists (select 1 from public.financial_accounts where negotiation_id = new.id) then
      select trim(brand || ' ' || model || ' ' || coalesce(plate, '')) into v_label from public.vehicles where id = new.vehicle_id;
      select id into v_cat from public.categories where company_id = new.company_id and kind = 'income' and name = 'Venda de veículo';

      if v_cash > 0 then
        v_down := least(new.down_payment, v_cash);
        v_rest := v_cash - v_down;
        v_n := greatest(new.installments, 1);

        if v_down > 0 then
          insert into public.financial_accounts (company_id, kind, description, amount, due_date, payment_method, category_id, vehicle_id, negotiation_id, customer_id, created_by)
          values (new.company_id, 'receivable', format('Entrada – %s (#%s)', v_label, new.number), v_down, current_date, new.payment_method, v_cat, new.vehicle_id, new.id, new.customer_id, new.seller_id);
        end if;

        if v_rest > 0 then
          v_each := round(v_rest / v_n, 2);
          for i in 1..v_n loop
            insert into public.financial_accounts (company_id, kind, description, amount, due_date, payment_method, category_id, vehicle_id, negotiation_id, customer_id, installment_no, installments_total, created_by)
            values (
              new.company_id, 'receivable',
              format('%s (#%s) – parcela %s/%s', v_label, new.number, i, v_n),
              case when i = v_n then v_rest - v_each * (v_n - 1) else v_each end,
              (coalesce(new.first_due_date, current_date + 30) + ((i - 1) * interval '1 month'))::date,
              new.payment_method, v_cat, new.vehicle_id, new.id, new.customer_id, i, v_n, new.seller_id
            );
          end loop;
        end if;
      elsif v_cash < 0 then
        select id into v_cc from public.cost_centers where company_id = new.company_id and code = 'acquisition';
        insert into public.financial_accounts (company_id, kind, description, amount, due_date, payment_method, cost_center_id, vehicle_id, negotiation_id, customer_id, created_by)
        values (new.company_id, 'payable', format('Diferença da troca devolvida ao cliente – %s (#%s)', v_label, new.number), -v_cash, current_date, new.payment_method, v_cc, new.vehicle_id, new.id, new.customer_id, new.seller_id);
      end if;
    end if;

    insert into public.negotiation_timeline (company_id, negotiation_id, event_type, description)
    values (new.company_id, new.id, 'won', format('Venda concluída por R$ %s', to_char(new.sale_price, 'FM999999990.00')));

  elsif tg_op = 'UPDATE' and old.status = 'won' and new.status in ('canceled','lost') then
    update public.vehicles set status = 'available', sale_price = null where id = new.vehicle_id;
    delete from public.vehicle_costs where negotiation_id = new.id;
    delete from public.commissions where negotiation_id = new.id and status = 'pending';
    update public.financial_accounts set status = 'canceled' where negotiation_id = new.id and status = 'pending';
  end if;

  return null;
end $$;

create trigger negotiations_after after insert or update on public.negotiations
for each row execute function public.negotiations_after();

-- ---------- workshop ----------
create function public.service_orders_before() returns trigger
language plpgsql as $$
begin
  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, current_date);
  else
    new.completed_at := null;
  end if;
  return new;
end $$;

create trigger service_orders_before before insert or update on public.service_orders
for each row execute function public.service_orders_before();

create function public.service_items_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_os uuid := coalesce(new.service_order_id, old.service_order_id);
begin
  update public.service_orders
  set total_cost = (select coalesce(sum(total), 0) from public.service_items where service_order_id = v_os)
  where id = v_os;
  return null;
end $$;

create trigger service_items_sync after insert or update or delete on public.service_items
for each row execute function public.service_items_sync();

-- Completed orders become vehicle costs automatically
create function public.service_orders_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' then
    insert into public.vehicle_costs (company_id, vehicle_id, category, description, amount, incurred_on, service_order_id)
    values (new.company_id, new.vehicle_id, 'workshop', format('OS #%s – %s', new.number, new.description), new.total_cost, new.completed_at, new.id)
    on conflict (service_order_id) where service_order_id is not null
    do update set amount = excluded.amount, description = excluded.description, incurred_on = excluded.incurred_on;
  else
    delete from public.vehicle_costs where service_order_id = new.id;
  end if;
  return null;
end $$;

create trigger service_orders_sync after insert or update on public.service_orders
for each row execute function public.service_orders_sync();

-- ---------- finance ----------
create function public.financial_accounts_before() returns trigger
language plpgsql as $$
begin
  if new.status = 'paid' then
    new.paid_at := coalesce(new.paid_at, now());
    new.paid_amount := coalesce(new.paid_amount, new.amount);
  else
    new.paid_at := null;
    new.paid_amount := null;
  end if;
  return new;
end $$;

create trigger financial_accounts_before before insert or update on public.financial_accounts
for each row execute function public.financial_accounts_before();

create function public.financial_accounts_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    insert into public.financial_transactions
      (company_id, kind, amount, occurred_on, description, payment_method, category_id, cost_center_id, account_id, vehicle_id, negotiation_id, vehicle_cost_category, created_by)
    values
      (new.company_id, case when new.kind = 'receivable' then 'income'::public.tx_kind else 'expense'::public.tx_kind end,
       new.paid_amount, new.paid_at::date, new.description, new.payment_method, new.category_id, new.cost_center_id,
       new.id, new.vehicle_id, new.negotiation_id, new.vehicle_cost_category, auth.uid());

    if new.recurrence <> 'none' then
      insert into public.financial_accounts
        (company_id, kind, description, amount, due_date, payment_method, category_id, cost_center_id, vehicle_id, vehicle_cost_category, supplier, recurrence, notes, created_by)
      values
        (new.company_id, new.kind, new.description, new.amount,
         (new.due_date + case new.recurrence when 'weekly' then interval '1 week' when 'monthly' then interval '1 month' else interval '1 year' end)::date,
         new.payment_method, new.category_id, new.cost_center_id, new.vehicle_id, new.vehicle_cost_category, new.supplier, new.recurrence, new.notes, new.created_by);
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'paid' and new.status <> 'paid' then
    delete from public.financial_transactions where account_id = new.id;
  end if;
  return null;
end $$;

create trigger financial_accounts_after after insert or update on public.financial_accounts
for each row execute function public.financial_accounts_after();

create function public.financial_transactions_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'expense' and new.vehicle_id is not null and new.vehicle_cost_category is not null then
    insert into public.vehicle_costs (company_id, vehicle_id, category, description, amount, incurred_on, transaction_id)
    values (new.company_id, new.vehicle_id, new.vehicle_cost_category, new.description, new.amount, new.occurred_on, new.id);
  end if;
  return null;
end $$;

create trigger financial_transactions_after after insert on public.financial_transactions
for each row execute function public.financial_transactions_after();

-- ---------- RPC: dashboard ----------
create function public.dashboard_kpis(p_month date default date_trunc('month', current_date)::date)
returns jsonb
language plpgsql stable set search_path = public as $$
declare
  m_start date := date_trunc('month', p_month)::date;
  m_end date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_vehicle_profit numeric;
  v_operating numeric;
  r jsonb;
begin
  select coalesce(sum(net_profit), 0) into v_vehicle_profit
  from public.v_vehicle_financials where status = 'sold' and sold_date >= m_start and sold_date < m_end;

  select coalesce(sum(t.amount), 0) into v_operating
  from public.financial_transactions t
  left join public.cost_centers cc on cc.id = t.cost_center_id
  where t.kind = 'expense' and t.vehicle_id is null and t.occurred_on >= m_start and t.occurred_on < m_end
    and coalesce(cc.dre_group, 'operating') = 'operating';

  select jsonb_build_object(
    'stock_count', (select count(*) from public.vehicles where status <> 'sold'),
    'stock_asking_value', (select coalesce(sum(asking_price), 0) from public.vehicles where status <> 'sold'),
    'stock_equity', (select coalesce(sum(total_cost), 0) from public.v_vehicle_financials where status in ('available','reserved','in_preparation')),
    'sold_month', (select count(*) from public.vehicles where status = 'sold' and sold_date >= m_start and sold_date < m_end),
    'revenue_month', (select coalesce(sum(sale_price), 0) from public.vehicles where status = 'sold' and sold_date >= m_start and sold_date < m_end),
    'vehicle_profit_month', v_vehicle_profit,
    'operating_expenses_month', v_operating,
    'net_profit_month', v_vehicle_profit - v_operating,
    'avg_ticket', (select coalesce(avg(sale_price), 0) from public.vehicles where status = 'sold' and sold_date >= m_start and sold_date < m_end),
    'avg_turnover_days', (select coalesce(round(avg(days_in_stock)), 0) from public.v_vehicle_financials where status = 'sold' and sold_date >= current_date - 365),
    'payable_due', (select coalesce(sum(amount), 0) from public.financial_accounts where kind = 'payable' and status = 'pending' and due_date <= current_date + 7),
    'receivable_due', (select coalesce(sum(amount), 0) from public.financial_accounts where kind = 'receivable' and status = 'pending' and due_date <= current_date + 7),
    'payable_overdue_count', (select count(*) from public.financial_accounts where kind = 'payable' and status = 'pending' and due_date < current_date),
    'receivable_overdue_count', (select count(*) from public.financial_accounts where kind = 'receivable' and status = 'pending' and due_date < current_date),
    'stock_by_status', (select coalesce(jsonb_agg(jsonb_build_object('status', status, 'count', n)), '[]') from (select status, count(*) n from public.vehicles group by status) s),
    'revenue_by_month', (
      select coalesce(jsonb_agg(jsonb_build_object('month', to_char(g.m, 'YYYY-MM'), 'revenue', coalesce(x.revenue, 0), 'profit', coalesce(x.profit, 0), 'units', coalesce(x.units, 0)) order by g.m), '[]')
      from generate_series(m_start - interval '11 months', m_start, interval '1 month') as g(m)
      left join (
        select date_trunc('month', sold_date)::date as m, sum(sale_price) revenue, sum(net_profit) profit, count(*) units
        from public.v_vehicle_financials where status = 'sold' group by 1
      ) x on x.m = g.m::date
    ),
    'top_vehicles', (
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label, 'net_profit', net_profit, 'margin_pct', margin_pct)), '[]')
      from (
        select id, trim(brand || ' ' || model || ' ' || coalesce(plate, '')) as label, net_profit, margin_pct
        from public.v_vehicle_financials where status = 'sold' and sold_date >= current_date - 365
        order by net_profit desc nulls last limit 5
      ) tv
    ),
    'top_sellers', (
      select coalesce(jsonb_agg(jsonb_build_object('seller_id', seller_id, 'name', name, 'units', units, 'revenue', revenue)), '[]')
      from (
        select n.seller_id, p.full_name as name, count(*) units, sum(n.sale_price) revenue
        from public.negotiations n join public.profiles p on p.id = n.seller_id
        where n.status = 'won' and n.closed_at >= m_start and n.closed_at < m_end
        group by n.seller_id, p.full_name order by revenue desc limit 5
      ) ts
    ),
    'funnel', (
      select jsonb_build_array(
        jsonb_build_object('stage', 'lead', 'count', count(*) filter (where status <> 'canceled')),
        jsonb_build_object('stage', 'visit', 'count', count(*) filter (where status in ('visit','proposal','negotiating','won'))),
        jsonb_build_object('stage', 'proposal', 'count', count(*) filter (where status in ('proposal','negotiating','won'))),
        jsonb_build_object('stage', 'negotiating', 'count', count(*) filter (where status in ('negotiating','won'))),
        jsonb_build_object('stage', 'won', 'count', count(*) filter (where status = 'won'))
      )
      from public.negotiations where created_at >= m_start - interval '5 months' and created_at < m_end
    )
  ) into r;

  return r;
end $$;

-- ---------- RPC: DRE ----------
create function public.dre(p_from date, p_to date) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_revenue numeric; v_cogs numeric; v_units int; v_costs jsonb; v_costs_total numeric;
  v_ops jsonb; v_ops_total numeric; v_net numeric;
begin
  select coalesce(sum(sale_price), 0), coalesce(sum(purchase_price), 0), count(*),
         coalesce(sum(costs_total), 0),
         jsonb_build_object(
           'workshop', coalesce(sum(workshop_cost), 0), 'documentation', coalesce(sum(documentation_cost), 0),
           'maintenance', coalesce(sum(maintenance_cost), 0), 'preparation', coalesce(sum(preparation_cost), 0),
           'commission', coalesce(sum(commission_cost), 0), 'tax', coalesce(sum(tax_cost), 0), 'other', coalesce(sum(other_cost), 0))
  into v_revenue, v_cogs, v_units, v_costs_total, v_costs
  from public.v_vehicle_financials where status = 'sold' and sold_date between p_from and p_to;

  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'amount', amount) order by amount desc), '[]'), coalesce(sum(amount), 0)
  into v_ops, v_ops_total
  from (
    select coalesce(cc.name, 'Sem centro de custo') as name, sum(t.amount) as amount
    from public.financial_transactions t
    left join public.cost_centers cc on cc.id = t.cost_center_id
    where t.kind = 'expense' and t.vehicle_id is null and t.occurred_on between p_from and p_to
      and coalesce(cc.dre_group, 'operating') = 'operating'
    group by 1
  ) o;

  v_net := v_revenue - v_cogs - v_costs_total - v_ops_total;

  return jsonb_build_object(
    'units', v_units,
    'revenue', v_revenue,
    'cogs', v_cogs,
    'gross_profit', v_revenue - v_cogs,
    'vehicle_costs', v_costs,
    'vehicle_costs_total', v_costs_total,
    'operating_expenses', v_ops,
    'operating_expenses_total', v_ops_total,
    'net_profit', v_net,
    'margin_pct', case when v_revenue > 0 then round(v_net / v_revenue * 100, 2) else 0 end
  );
end $$;

-- ---------- RPC: cash flow ----------
create function public.cash_flow(p_from date, p_to date, p_period text default 'day')
returns table (period date, income numeric, expense numeric, balance numeric)
language sql stable set search_path = public as $$
  select date_trunc(case when p_period in ('day','week','month','year') then p_period else 'day' end, occurred_on)::date as period,
         coalesce(sum(amount) filter (where kind = 'income'), 0) as income,
         coalesce(sum(amount) filter (where kind = 'expense'), 0) as expense,
         coalesce(sum(amount) filter (where kind = 'income'), 0) - coalesce(sum(amount) filter (where kind = 'expense'), 0) as balance
  from public.financial_transactions
  where occurred_on between p_from and p_to
  group by 1 order by 1
$$;

-- ---------- RPC: alerts ----------
create function public.generate_alerts() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid := public.current_company_id();
  v_doc_days int;
  v_stale int;
  v_total int := 0;
  v_rows int;
  m_start date := date_trunc('month', current_date)::date;
begin
  if v_company is null then return 0; end if;
  select document_alert_days, stale_stock_days into v_doc_days, v_stale from public.companies where id = v_company;

  insert into public.notifications (company_id, target_roles, kind, title, body, link, dedupe_key)
  select v_company, array['admin','manager','finance'], 'account_overdue', 'Conta vencida',
         format('%s – R$ %s venceu em %s', description, to_char(amount, 'FM999999990.00'), to_char(due_date, 'DD/MM/YYYY')),
         '/financeiro/contas', 'overdue:' || id
  from public.financial_accounts where company_id = v_company and status = 'pending' and due_date < current_date
  on conflict (company_id, dedupe_key) do nothing;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  insert into public.notifications (company_id, target_roles, kind, title, body, link, dedupe_key)
  select v_company, array['admin','manager','finance'], 'account_due', 'Conta vencendo em breve',
         format('%s – R$ %s vence em %s', description, to_char(amount, 'FM999999990.00'), to_char(due_date, 'DD/MM/YYYY')),
         '/financeiro/contas', 'due:' || id || ':' || due_date
  from public.financial_accounts
  where company_id = v_company and status = 'pending' and due_date between current_date and current_date + 3
  on conflict (company_id, dedupe_key) do nothing;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  insert into public.notifications (company_id, target_roles, kind, title, body, link, dedupe_key)
  select v_company, array['admin','manager','seller'], 'document_expiring', 'Documentação a vencer',
         format('%s %s (%s): %s vence em %s', brand, model, coalesce(plate, 's/ placa'), d.label, to_char(d.due, 'DD/MM/YYYY')),
         '/estoque/' || v.id, 'doc:' || v.id || ':' || d.label || ':' || d.due
  from public.vehicles v
  cross join lateral (values ('IPVA', v.ipva_due_date), ('Licenciamento', v.licensing_due_date)) as d(label, due)
  where v.company_id = v_company and v.status <> 'sold' and d.due is not null and d.due <= current_date + v_doc_days
  on conflict (company_id, dedupe_key) do nothing;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  insert into public.notifications (company_id, target_roles, kind, title, body, link, dedupe_key)
  select v_company, array['admin','manager'], 'stale_stock', 'Veículo parado em estoque',
         format('%s %s está há %s dias em estoque', brand, model, current_date - entry_date),
         '/estoque/' || id, 'stale:' || id || ':' || to_char(current_date, 'IYYY-IW')
  from public.vehicles
  where company_id = v_company and status in ('available','reserved','in_preparation') and current_date - entry_date > v_stale
  on conflict (company_id, dedupe_key) do nothing;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  insert into public.notifications (company_id, target_roles, kind, title, body, link, dedupe_key)
  select v_company, array['admin','manager'], 'goal_reached', 'Meta de vendas atingida',
         format('Faturamento do mês alcançou a meta de R$ %s', to_char(g.target_amount, 'FM999999990.00')),
         '/dashboard', 'goal:' || g.id
  from public.sales_goals g
  where g.company_id = v_company and g.seller_id is null and g.month = m_start and g.target_amount > 0
    and (select coalesce(sum(sale_price), 0) from public.vehicles where company_id = v_company and status = 'sold' and sold_date >= m_start) >= g.target_amount
  on conflict (company_id, dedupe_key) do nothing;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  return v_total;
end $$;

revoke execute on function public.generate_alerts() from public, anon;
grant execute on function public.generate_alerts() to authenticated;
