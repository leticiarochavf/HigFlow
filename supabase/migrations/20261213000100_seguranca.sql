-- HigFlow: endurecimento de segurança (13/12/2026)
-- 1) Técnico só LÊ o que é dele: as próprias OS (itens, anotações, clientes dessas OS),
--    a própria ficha e as fichas dos colegas das mesmas OS, as próprias comissões.
--    Despesas, contratos e retornos passam a ser só do administrador.
-- 2) Técnico só ATUALIZA OS em que está escalado (o gatilho os_func_guard continua limitando as colunas).
-- 3) Anotação do técnico sai sempre em nome dele e só em OS dele.
-- 4) Novo cadastro NÃO vira mais proprietário automaticamente (o dono já existe).
-- 5) gerar_os_contratos usa a data de Brasília, não a de UTC.
-- Idempotente: pode rodar mais de uma vez.

-- ---------- quem sou eu (ficha de funcionário ativa da conta logada) ----------
create or replace function public.my_func_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.funcionarios where user_id = (select auth.uid()) and ativo limit 1
$$;
revoke execute on function public.my_func_id() from public, anon;
grant  execute on function public.my_func_id() to authenticated;

-- OS em que a conta logada está escalada (security definer: evita recursão entre policies)
create or replace function public.os_minha(p_os uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ordens_servico o
    where o.id = p_os and public.my_func_id() = any(o.funcionario_ids))
$$;
revoke execute on function public.os_minha(uuid) from public, anon;
grant  execute on function public.os_minha(uuid) to authenticated;

create or replace function public.cliente_meu(p_cliente uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ordens_servico o
    where o.cliente_id = p_cliente and public.my_func_id() = any(o.funcionario_ids))
$$;
revoke execute on function public.cliente_meu(uuid) from public, anon;
grant  execute on function public.cliente_meu(uuid) to authenticated;

create or replace function public.colega_meu(p_func uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_func = public.my_func_id() or exists (
    select 1 from public.ordens_servico o
    where public.my_func_id() = any(o.funcionario_ids) and p_func = any(o.funcionario_ids))
$$;
revoke execute on function public.colega_meu(uuid) from public, anon;
grant  execute on function public.colega_meu(uuid) to authenticated;

-- ---------- leitura ----------
drop policy if exists ordens_servico_sel on public.ordens_servico;
create policy ordens_servico_sel on public.ordens_servico for select to authenticated
  using (public.is_admin() or (public.my_func_id() is not null and public.my_func_id() = any(funcionario_ids)));

drop policy if exists os_itens_sel on public.os_itens;
create policy os_itens_sel on public.os_itens for select to authenticated
  using (public.is_admin() or public.os_minha(os_id));

drop policy if exists os_notas_sel on public.os_notas;
create policy os_notas_sel on public.os_notas for select to authenticated
  using (public.is_admin() or public.os_minha(os_id));

drop policy if exists clientes_sel on public.clientes;
create policy clientes_sel on public.clientes for select to authenticated
  using (public.is_admin() or public.cliente_meu(id));

drop policy if exists funcionarios_sel on public.funcionarios;
create policy funcionarios_sel on public.funcionarios for select to authenticated
  using (public.is_admin() or public.colega_meu(id));

drop policy if exists comissoes_sel on public.comissoes;
create policy comissoes_sel on public.comissoes for select to authenticated
  using (public.is_admin() or funcionario_id = public.my_func_id());

drop policy if exists despesas_sel on public.despesas;
create policy despesas_sel on public.despesas for select to authenticated using (public.is_admin());

drop policy if exists contratos_sel on public.contratos;
create policy contratos_sel on public.contratos for select to authenticated using (public.is_admin());

drop policy if exists retornos_sel on public.retornos;
create policy retornos_sel on public.retornos for select to authenticated using (public.is_admin());

-- servicos_sel continua: qualquer pessoa com acesso vê o catálogo de serviços.

-- ---------- escrita do técnico ----------
drop policy if exists os_func_upd on public.ordens_servico;
create policy os_func_upd on public.ordens_servico for update to authenticated
  using (public.my_func_id() is not null and public.my_func_id() = any(funcionario_ids))
  with check (public.my_func_id() is not null and public.my_func_id() = any(funcionario_ids));

drop policy if exists os_notas_func_ins on public.os_notas;
create policy os_notas_func_ins on public.os_notas for insert to authenticated
  with check (
    public.is_admin()
    or (public.os_minha(os_id) and funcionario_id is not distinct from public.my_func_id())
  );

-- ---------- novo cadastro: só cria o perfil ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, new.raw_user_meta_data->>'name', new.email)
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------- contratos na data de Brasília ----------
create or replace function public.hoje_br() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

create or replace function public.gerar_os_contratos(p_horizonte date default public.hoje_br() + 7) returns int
language plpgsql security invoker set search_path = '' as $$
declare c record; dt date; n int := 0; v_os uuid;
begin
  if not public.is_admin() then raise exception 'sem permissao' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('gerar_os_contratos'));
  for c in select * from public.contratos where ativo and proxima_data <= p_horizonte order by proxima_data for update loop
    dt := c.proxima_data;
    while dt <= p_horizonte loop
      insert into public.ordens_servico (cliente_id, data, hora, funcionario_ids, desconto, total, status, pagamento_forma, pagamento_status, obs, contrato_id)
      values (c.cliente_id, dt, c.hora, c.funcionario_ids, 0, c.total, 'agendada', c.forma, 'pendente', c.obs, c.id)
      returning id into v_os;
      insert into public.os_itens (os_id, servico_id, nome, qtd, preco, unidade, ordem)
      select v_os, nullif(t.i->>'servico_id', '')::uuid, t.i->>'nome', coalesce((t.i->>'qtd')::numeric, 1),
             coalesce((t.i->>'preco')::numeric, 0), coalesce(t.i->>'unidade', 'un'), t.ord::int
      from jsonb_array_elements(c.itens) with ordinality as t(i, ord);
      n := n + 1;
      dt := case c.frequencia
        when 'semanal'   then dt + 7
        when 'quinzenal' then dt + 14
        when 'bimestral' then (dt + interval '2 months')::date
        when 'trimestral' then (dt + interval '3 months')::date
        else (dt + interval '1 month')::date end;
    end loop;
    update public.contratos set proxima_data = dt where id = c.id;
  end loop;
  return n;
end $$;

revoke execute on function public.gerar_os_contratos(date) from public, anon;
grant  execute on function public.gerar_os_contratos(date) to authenticated;
