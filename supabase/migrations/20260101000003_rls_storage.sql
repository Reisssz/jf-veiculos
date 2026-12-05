-- JF Veículos: Row Level Security, storage and realtime

alter table public.companies enable row level security;
alter table public.profiles enable row level security;

-- Applies tenant isolation + role-based write access on a table
create function public._rls_tenant(t text, read_roles text[], write_roles text[], delete_roles text[] default null)
returns void language plpgsql as $$
begin
  execute format('alter table public.%I enable row level security', t);
  if read_roles is null then
    execute format('create policy %I on public.%I for select to authenticated using (company_id = public.current_company_id())', t || '_select', t);
  else
    execute format('create policy %I on public.%I for select to authenticated using (company_id = public.current_company_id() and public.has_role(%L::text[]))', t || '_select', t, read_roles);
  end if;
  execute format('create policy %I on public.%I for insert to authenticated with check (company_id = public.current_company_id() and public.has_role(%L::text[]))', t || '_insert', t, write_roles);
  execute format('create policy %I on public.%I for update to authenticated using (company_id = public.current_company_id() and public.has_role(%L::text[])) with check (company_id = public.current_company_id())', t || '_update', t, write_roles);
  execute format('create policy %I on public.%I for delete to authenticated using (company_id = public.current_company_id() and public.has_role(%L::text[]))', t || '_delete', t, coalesce(delete_roles, write_roles));
end $$;

-- companies / profiles
create policy companies_select on public.companies for select to authenticated using (id = public.current_company_id());
create policy companies_update on public.companies for update to authenticated
  using (id = public.current_company_id() and public.has_role(array['admin']))
  with check (id = public.current_company_id());

create policy profiles_select on public.profiles for select to authenticated using (company_id = public.current_company_id());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_update_admin on public.profiles for update to authenticated
  using (company_id = public.current_company_id() and public.has_role(array['admin']))
  with check (company_id = public.current_company_id());

-- vehicles and attachments
select public._rls_tenant('vehicles', null, array['admin','manager','seller'], array['admin','manager']);
select public._rls_tenant('vehicle_photos', null, array['admin','manager','seller','mechanic']);
select public._rls_tenant('vehicle_damages', null, array['admin','manager','seller','mechanic']);
select public._rls_tenant('vehicle_documents', null, array['admin','manager','seller']);
select public._rls_tenant('vehicle_costs', null, array['admin','manager','finance']);

alter table public.vehicle_status_history enable row level security;
create policy vehicle_status_history_select on public.vehicle_status_history for select to authenticated
  using (company_id = public.current_company_id());

-- CRM
select public._rls_tenant('customers', array['admin','manager','seller','finance'], array['admin','manager','seller'], array['admin','manager']);
select public._rls_tenant('customer_interactions', array['admin','manager','seller'], array['admin','manager','seller']);

-- negotiations: sellers only see their own
select public._rls_tenant('negotiations', array['admin','manager','finance'], array['admin','manager'], array['admin','manager']);
drop policy negotiations_select on public.negotiations;
drop policy negotiations_insert on public.negotiations;
drop policy negotiations_update on public.negotiations;
create policy negotiations_select on public.negotiations for select to authenticated
  using (company_id = public.current_company_id() and (public.has_role(array['admin','manager','finance']) or seller_id = auth.uid()));
create policy negotiations_insert on public.negotiations for insert to authenticated
  with check (company_id = public.current_company_id()
    and (public.has_role(array['admin','manager']) or (public.has_role(array['seller']) and seller_id = auth.uid())));
create policy negotiations_update on public.negotiations for update to authenticated
  using (company_id = public.current_company_id()
    and (public.has_role(array['admin','manager']) or (public.has_role(array['seller']) and seller_id = auth.uid())))
  with check (company_id = public.current_company_id());

select public._rls_tenant('trade_ins', null, array['admin','manager','seller']);
select public._rls_tenant('negotiation_documents', null, array['admin','manager','seller']);

alter table public.negotiation_timeline enable row level security;
create policy negotiation_timeline_select on public.negotiation_timeline for select to authenticated
  using (company_id = public.current_company_id());
create policy negotiation_timeline_insert on public.negotiation_timeline for insert to authenticated
  with check (company_id = public.current_company_id() and public.has_role(array['admin','manager','seller']));

-- commissions: sellers read their own
alter table public.commissions enable row level security;
create policy commissions_select on public.commissions for select to authenticated
  using (company_id = public.current_company_id() and (public.has_role(array['admin','manager','finance']) or seller_id = auth.uid()));
create policy commissions_update on public.commissions for update to authenticated
  using (company_id = public.current_company_id() and public.has_role(array['admin','manager','finance']))
  with check (company_id = public.current_company_id());

select public._rls_tenant('sales_goals', null, array['admin','manager']);

-- workshop
select public._rls_tenant('service_orders', null, array['admin','manager','mechanic']);
select public._rls_tenant('service_items', null, array['admin','manager','mechanic']);

-- finance
select public._rls_tenant('cost_centers', null, array['admin','manager','finance']);
select public._rls_tenant('categories', null, array['admin','manager','finance']);
select public._rls_tenant('financial_accounts', array['admin','manager','finance'], array['admin','manager','finance']);
select public._rls_tenant('financial_transactions', array['admin','manager','finance'], array['admin','manager','finance']);
select public._rls_tenant('bank_statement_lines', array['admin','manager','finance'], array['admin','manager','finance']);

-- audit logs: read-only for admin/manager; rows are written by trigger
alter table public.audit_logs enable row level security;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (company_id = public.current_company_id() and public.has_role(array['admin','manager']));

-- notifications
alter table public.notifications enable row level security;
create policy notifications_select on public.notifications for select to authenticated
  using (company_id = public.current_company_id()
    and (user_id = auth.uid() or (user_id is null and (target_roles is null or public.current_user_role()::text = any (target_roles)))));
create policy notifications_update on public.notifications for update to authenticated
  using (company_id = public.current_company_id()
    and (user_id = auth.uid() or (user_id is null and (target_roles is null or public.current_user_role()::text = any (target_roles)))))
  with check (company_id = public.current_company_id());

drop function public._rls_tenant(text, text[], text[], text[]);

-- ---------- storage ----------
insert into storage.buckets (id, name, public) values
  ('vehicle-media', 'vehicle-media', false),
  ('documents', 'documents', false),
  ('company-assets', 'company-assets', true)
on conflict (id) do nothing;

-- First path segment is always the company id
create policy storage_private_select on storage.objects for select to authenticated
  using (bucket_id in ('vehicle-media','documents') and (storage.foldername(name))[1] = public.current_company_id()::text);
create policy storage_private_insert on storage.objects for insert to authenticated
  with check (bucket_id in ('vehicle-media','documents') and (storage.foldername(name))[1] = public.current_company_id()::text
              and public.has_role(array['admin','manager','seller','mechanic','finance']));
create policy storage_private_update on storage.objects for update to authenticated
  using (bucket_id in ('vehicle-media','documents') and (storage.foldername(name))[1] = public.current_company_id()::text
         and public.has_role(array['admin','manager','seller','mechanic','finance']));
create policy storage_private_delete on storage.objects for delete to authenticated
  using (bucket_id in ('vehicle-media','documents') and (storage.foldername(name))[1] = public.current_company_id()::text
         and public.has_role(array['admin','manager','seller','mechanic']));

create policy storage_assets_select on storage.objects for select using (bucket_id = 'company-assets');
create policy storage_assets_write on storage.objects for insert to authenticated
  with check (bucket_id = 'company-assets' and (storage.foldername(name))[1] = public.current_company_id()::text and public.has_role(array['admin']));
create policy storage_assets_update on storage.objects for update to authenticated
  using (bucket_id = 'company-assets' and (storage.foldername(name))[1] = public.current_company_id()::text and public.has_role(array['admin']));
create policy storage_assets_delete on storage.objects for delete to authenticated
  using (bucket_id = 'company-assets' and (storage.foldername(name))[1] = public.current_company_id()::text and public.has_role(array['admin']));

-- ---------- realtime ----------
alter publication supabase_realtime add table public.notifications, public.vehicles, public.financial_accounts, public.negotiations;
