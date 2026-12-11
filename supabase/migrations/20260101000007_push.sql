-- Web Push: dispositivos inscritos, controle de envio e geração de alertas por empresa (usada pelo agendador)

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());

-- Um mesmo navegador pode trocar de usuário: o upsert precisa ignorar a RLS da linha antiga.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.current_company_id() is null then
    raise exception 'Sessão inválida.' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (company_id, user_id, endpoint, p256dh, auth, user_agent)
  values (public.current_company_id(), auth.uid(), p_endpoint, p_p256dh, p_auth, p_user_agent)
  on conflict (endpoint) do update
    set company_id = excluded.company_id, user_id = excluded.user_id, p256dh = excluded.p256dh,
        auth = excluded.auth, user_agent = excluded.user_agent;
end $$;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- Notificações existentes não devem virar push em massa na primeira execução.
alter table public.notifications add column pushed_at timestamptz;
update public.notifications set pushed_at = now();
create index notifications_unpushed_idx on public.notifications (created_at) where pushed_at is null;

-- generate_alerts() passa a delegar para a versão por empresa, que o agendador chama sem sessão de usuário.
create function public.generate_alerts_for(p_company uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid := p_company;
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

revoke execute on function public.generate_alerts_for(uuid) from public, anon, authenticated;
grant execute on function public.generate_alerts_for(uuid) to service_role;

create or replace function public.generate_alerts() returns int
language sql security definer set search_path = public as $$
  select public.generate_alerts_for(public.current_company_id())
$$;
