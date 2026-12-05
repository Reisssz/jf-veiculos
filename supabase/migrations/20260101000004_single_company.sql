-- JF Veículos: instalação de empresa única. A primeira conta cria a empresa e vira administradora;
-- as demais ficam inativas (sem acesso a dados) até o administrador ativá-las em Configurações > Usuários.

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid;
  v_first boolean;
begin
  select id into v_company from public.companies order by created_at limit 1;
  if v_company is null then
    insert into public.companies (name, legal_name) values ('JF Veículos', 'JF Veículos') returning id into v_company;
  end if;

  v_first := not exists (select 1 from public.profiles where company_id = v_company);

  insert into public.profiles (id, company_id, full_name, role, active)
  values (
    new.id, v_company,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    case when v_first then 'admin'::public.app_role else 'seller'::public.app_role end,
    v_first
  );
  return new;
end $$;
