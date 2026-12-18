-- Anexos da OS (fotos e documentos nas anotações), 18/12/2026.
-- Arquivos no bucket PRIVADO "os-anexos", caminho "<os_id>/<arquivo>".
-- Admin vê e apaga tudo. Técnico vê e envia só nas OS em que está escalado e apaga só o que ele mesmo enviou.
-- Idempotente: pode rodar mais de uma vez.

create table if not exists public.os_anexos (
  id             uuid primary key default gen_random_uuid(),
  os_id          uuid not null references public.ordens_servico(id) on delete cascade,
  caminho        text not null unique,
  nome           text not null default '',
  tipo           text not null default '',
  tamanho        int  not null default 0 check (tamanho >= 0),
  legenda        text not null default '',
  em             timestamptz not null default now(),
  funcionario_id uuid references public.funcionarios(id) on delete set null,
  user_id        uuid default auth.uid() references auth.users(id) on delete set null,
  check (caminho like os_id::text || '/%')
);
create index if not exists os_anexos_os_idx on public.os_anexos (os_id);

alter table public.os_anexos enable row level security;

drop policy if exists os_anexos_sel on public.os_anexos;
create policy os_anexos_sel on public.os_anexos for select to authenticated
  using (public.is_admin() or public.os_minha(os_id));

drop policy if exists os_anexos_ins on public.os_anexos;
create policy os_anexos_ins on public.os_anexos for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (public.is_admin()
      or (public.os_minha(os_id) and funcionario_id is not distinct from public.my_func_id())));

drop policy if exists os_anexos_del on public.os_anexos;
create policy os_anexos_del on public.os_anexos for delete to authenticated
  using (public.is_admin() or (public.os_minha(os_id) and user_id = (select auth.uid())));

grant select, insert, delete on public.os_anexos to authenticated;

-- ---------- Storage ----------
-- Limite de 10 MB por arquivo; só imagens, PDF, Word, Excel e texto.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('os-anexos', 'os-anexos', false, 10485760, array[
  'image/jpeg','image/png','image/webp','image/heic','image/heif','image/gif',
  'application/pdf','text/plain',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- OS dona do arquivo, tirada da 1ª pasta do caminho (null se não for uuid).
create or replace function public.anexo_os(p_nome text) returns uuid
language sql immutable set search_path = '' as $$
  select case when split_part(p_nome, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
    then split_part(p_nome, '/', 1)::uuid end
$$;
revoke execute on function public.anexo_os(text) from public, anon;
grant  execute on function public.anexo_os(text) to authenticated;

drop policy if exists os_anexos_obj_sel on storage.objects;
create policy os_anexos_obj_sel on storage.objects for select to authenticated
  using (bucket_id = 'os-anexos' and (public.is_admin() or public.os_minha(public.anexo_os(name))));

drop policy if exists os_anexos_obj_ins on storage.objects;
create policy os_anexos_obj_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'os-anexos' and (public.is_admin() or public.os_minha(public.anexo_os(name))));

drop policy if exists os_anexos_obj_del on storage.objects;
create policy os_anexos_obj_del on storage.objects for delete to authenticated
  using (bucket_id = 'os-anexos'
    and (public.is_admin() or (public.os_minha(public.anexo_os(name)) and owner_id = (select auth.uid())::text)));
