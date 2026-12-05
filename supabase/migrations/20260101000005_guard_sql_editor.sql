-- Permite ativar/promover contas direto no SQL Editor do Supabase (sem usuário logado, auth.uid() é nulo).
-- Usuários logados continuam sujeitos à regra: só administradores alteram perfil, empresa e situação.

create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if (new.role is distinct from old.role or new.company_id is distinct from old.company_id or new.active is distinct from old.active)
     and not public.has_role(array['admin']) then
    raise exception 'Apenas administradores podem alterar perfil de acesso.' using errcode = '42501';
  end if;
  if new.company_id is distinct from old.company_id then
    raise exception 'Não é permitido trocar de empresa.' using errcode = '42501';
  end if;
  return new;
end $$;
