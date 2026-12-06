-- Diagnóstico e correção da conta pedrovenetillo168@gmail.com (rode no SQL Editor do Supabase)

-- 1) Estado atual: confirmação de e-mail, perfil e empresa
select u.email, u.email_confirmed_at, p.role, p.active, c.name as empresa
from auth.users u
left join public.profiles p on p.id = u.id
left join public.companies c on c.id = p.company_id
where u.email = 'pedrovenetillo168@gmail.com';

-- 2) Corrige tudo de uma vez: empresa, perfil admin ativo e e-mail confirmado
insert into public.companies (name, legal_name)
select 'JF Veículos', 'JF Veículos' where not exists (select 1 from public.companies);

insert into public.profiles (id, company_id, full_name, role, active)
select u.id, (select id from public.companies order by created_at limit 1), 'Pedro Venetillo', 'admin', true
from auth.users u
where u.email = 'pedrovenetillo168@gmail.com'
on conflict (id) do update set role = 'admin', active = true;

update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now())
where email = 'pedrovenetillo168@gmail.com';

-- 3) Confere
select u.email, u.email_confirmed_at is not null as confirmado, p.role, p.active, c.name as empresa
from auth.users u
join public.profiles p on p.id = u.id
join public.companies c on c.id = p.company_id
where u.email = 'pedrovenetillo168@gmail.com';
