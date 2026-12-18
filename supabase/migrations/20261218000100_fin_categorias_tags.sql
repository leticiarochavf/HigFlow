-- Financeiro: categorias e tags nos lançamentos, 18/12/2026.
-- • fin_categorias e fin_tags: o admin cria, renomeia e arquiva (arquivar esconde dos formulários,
--   mas os lançamentos antigos continuam com ela e os filtros continuam achando).
-- • despesas vira "lançamento": ganha tipo (saida/entrada), categoria_id e tags (despesa_tags, N por lançamento).
-- • Lançamentos antigos: a categoria em texto que já tinham vira uma categoria da tabela; quem não tiver
--   nenhuma fica em "Sem categoria". A coluna texto antiga (despesas.categoria) é mantida, só não é mais usada.
-- • Só admin lê e escreve (igual a despesas hoje).
-- Idempotente: pode rodar mais de uma vez.

create table if not exists public.fin_categorias (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (btrim(nome) <> ''),
  tipo       text not null default 'saida' check (tipo in ('saida','entrada','ambos')),
  arquivada  boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists fin_categorias_nome_uq on public.fin_categorias (lower(btrim(nome)));

create table if not exists public.fin_tags (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (btrim(nome) <> ''),
  arquivada  boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists fin_tags_nome_uq on public.fin_tags (lower(btrim(nome)));

alter table public.despesas add column if not exists tipo text not null default 'saida';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'despesas_tipo_chk') then
    alter table public.despesas add constraint despesas_tipo_chk check (tipo in ('saida','entrada'));
  end if;
end $$;
alter table public.despesas add column if not exists categoria_id uuid
  references public.fin_categorias(id) on delete set null;
create index if not exists despesas_categoria_idx on public.despesas (categoria_id);

create table if not exists public.despesa_tags (
  despesa_id uuid not null references public.despesas(id) on delete cascade,
  tag_id     uuid not null references public.fin_tags(id) on delete cascade,
  primary key (despesa_id, tag_id)
);
create index if not exists despesa_tags_tag_idx on public.despesa_tags (tag_id);

-- ---------- dados iniciais ----------
-- "Sem categoria" + as categorias que o sistema já oferecia + as que já estão em lançamentos.
insert into public.fin_categorias (nome, tipo)
select v.nome, 'ambos' from (values ('Sem categoria')) v(nome)
union all
select c, 'saida' from unnest(array['Produtos químicos','Combustível','Manutenção de equipamento','Equipamentos',
  'Marketing','Salários','Aluguel','Impostos e taxas','Alimentação','Outros']) c
union all
select distinct btrim(categoria), 'saida' from public.despesas where btrim(coalesce(categoria,'')) <> ''
on conflict do nothing;

update public.despesas d set categoria_id = c.id
  from public.fin_categorias c
 where d.categoria_id is null
   and lower(btrim(c.nome)) = lower(btrim(coalesce(nullif(btrim(d.categoria), ''), 'Sem categoria')));

-- ---------- segurança ----------
alter table public.fin_categorias enable row level security;
alter table public.fin_tags       enable row level security;
alter table public.despesa_tags   enable row level security;

drop policy if exists fin_categorias_adm on public.fin_categorias;
create policy fin_categorias_adm on public.fin_categorias for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists fin_tags_adm on public.fin_tags;
create policy fin_tags_adm on public.fin_tags for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists despesa_tags_adm on public.despesa_tags;
create policy despesa_tags_adm on public.despesa_tags for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.fin_categorias, public.fin_tags, public.despesa_tags to authenticated;

-- tempo real (a tela recarrega quando muda)
do $$
declare t text;
begin
  foreach t in array array['fin_categorias','fin_tags','despesa_tags'] loop
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
