-- Base de acesso: proprietário (owners), perfis e is_owner(). Precisa rodar antes do modelo.
-- Já aplicado no Supabase de produção em 07/12/2026; aqui só para recriar o banco do zero.

-- HigFlow: setup inicial (owners, profiles, is_owner, gatilho de novo usuário)
create table if not exists public.owners (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  name       text,
  email      text,
  created_at timestamptz not null default now()
);
alter table public.owners enable row level security;
alter table public.profiles enable row level security;
drop policy if exists owners_sel on public.owners;
create policy owners_sel on public.owners for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.owners where user_id = (select auth.uid()))
$$;
revoke execute on function public.is_owner() from public, anon;
grant  execute on function public.is_owner() to authenticated;

-- todo novo cadastro ganha um perfil; o primeiro vira proprietário
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, new.raw_user_meta_data->>'name', new.email)
  on conflict (id) do nothing;
  perform pg_advisory_xact_lock(hashtext('higflow_owner'));
  if not exists (select 1 from public.owners) then
    insert into public.owners (user_id) values (new.id);
  end if;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

