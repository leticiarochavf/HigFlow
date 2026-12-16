-- Comissão por venda fechada: a OS guarda quem fechou a venda (fechado_por); só ele recebe comissão.
-- Regra de cada funcionário (funcionarios.comissao_tipo/valor): pct = % do valor da OS; fixo = R$ por serviço.
alter table public.ordens_servico add column if not exists fechado_por uuid references public.funcionarios(id) on delete set null;
create index if not exists ordens_servico_fechado_por_idx on public.ordens_servico (fechado_por);

-- Quem fechou a venda vê a OS (só leitura), os itens e o nome do cliente, para conferir a comissão.
-- Não muda escrita: alterar a OS continua só para admin e equipe escalada.
create or replace function public.os_vendida(p_os uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ordens_servico o
    where o.id = p_os and public.my_func_id() is not null and o.fechado_por = public.my_func_id())
$$;
revoke execute on function public.os_vendida(uuid) from public, anon;
grant  execute on function public.os_vendida(uuid) to authenticated;

create or replace function public.cliente_meu(p_cliente uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ordens_servico o
    where o.cliente_id = p_cliente
      and (public.my_func_id() = any(o.funcionario_ids) or o.fechado_por = public.my_func_id()))
$$;

drop policy if exists ordens_servico_sel on public.ordens_servico;
create policy ordens_servico_sel on public.ordens_servico for select to authenticated
  using (public.is_admin() or (public.my_func_id() is not null
    and (public.my_func_id() = any(funcionario_ids) or fechado_por = public.my_func_id())));

drop policy if exists os_itens_sel on public.os_itens;
create policy os_itens_sel on public.os_itens for select to authenticated
  using (public.is_admin() or public.os_minha(os_id) or public.os_vendida(os_id));

create or replace function public.salvar_os(p_id uuid, p_os jsonb, p_itens jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_func uuid[] := coalesce(array(select jsonb_array_elements_text(p_os->'funcionario_ids'))::uuid[], '{}');
begin
  if not public.is_admin() then raise exception 'sem permissao' using errcode = '42501'; end if;

  if v_id is null then
    insert into public.ordens_servico (
      cliente_id, data, hora, duracao, status, desconto, total, cor, obs, funcionario_ids,
      pagamento_forma, pagamento_status, pago_em, concluida_em, contrato_id,
      nf_numero, nf_serie, nf_emissao, nf_link, valor_antecipado, fechado_por)
    values (
      (p_os->>'cliente_id')::uuid, (p_os->>'data')::date, nullif(p_os->>'hora', '')::time,
      nullif(p_os->>'duracao', '')::int, coalesce(p_os->>'status', 'agendada'),
      coalesce((p_os->>'desconto')::numeric, 0), coalesce((p_os->>'total')::numeric, 0),
      nullif(p_os->>'cor', ''), coalesce(p_os->>'obs', ''), v_func,
      coalesce(p_os->>'pagamento_forma', 'pix'), coalesce(p_os->>'pagamento_status', 'pendente'),
      nullif(p_os->>'pago_em', '')::date, nullif(p_os->>'concluida_em', '')::date,
      nullif(p_os->>'contrato_id', '')::uuid,
      coalesce(p_os->>'nf_numero', ''), coalesce(p_os->>'nf_serie', ''),
      nullif(p_os->>'nf_emissao', '')::date, coalesce(p_os->>'nf_link', ''),
      coalesce((p_os->>'valor_antecipado')::numeric, 0),
      nullif(p_os->>'fechado_por', '')::uuid)
    returning id into v_id;
  else
    update public.ordens_servico set
      cliente_id = (p_os->>'cliente_id')::uuid,
      data = (p_os->>'data')::date,
      hora = nullif(p_os->>'hora', '')::time,
      duracao = nullif(p_os->>'duracao', '')::int,
      status = coalesce(p_os->>'status', status),
      desconto = coalesce((p_os->>'desconto')::numeric, 0),
      total = coalesce((p_os->>'total')::numeric, 0),
      cor = nullif(p_os->>'cor', ''),
      obs = coalesce(p_os->>'obs', ''),
      funcionario_ids = v_func,
      pagamento_forma = coalesce(p_os->>'pagamento_forma', pagamento_forma),
      pagamento_status = coalesce(p_os->>'pagamento_status', pagamento_status),
      pago_em = nullif(p_os->>'pago_em', '')::date,
      concluida_em = nullif(p_os->>'concluida_em', '')::date,
      nf_numero  = case when p_os ? 'nf_numero'  then coalesce(p_os->>'nf_numero', '')  else nf_numero  end,
      nf_serie   = case when p_os ? 'nf_serie'   then coalesce(p_os->>'nf_serie', '')   else nf_serie   end,
      nf_emissao = case when p_os ? 'nf_emissao' then nullif(p_os->>'nf_emissao', '')::date else nf_emissao end,
      nf_link    = case when p_os ? 'nf_link'    then coalesce(p_os->>'nf_link', '')    else nf_link    end,
      valor_antecipado = case when p_os ? 'valor_antecipado' then coalesce((p_os->>'valor_antecipado')::numeric, 0) else valor_antecipado end,
      fechado_por = case when p_os ? 'fechado_por' then nullif(p_os->>'fechado_por', '')::uuid else fechado_por end
    where id = v_id;
    if not found then raise exception 'OS nao encontrada' using errcode = 'P0002'; end if;
  end if;

  delete from public.os_itens where os_id = v_id;
  insert into public.os_itens (os_id, servico_id, nome, qtd, preco, unidade, ordem)
  select v_id, nullif(t.i->>'servico_id', '')::uuid, t.i->>'nome',
         coalesce((t.i->>'qtd')::numeric, 1), coalesce((t.i->>'preco')::numeric, 0),
         coalesce(t.i->>'unidade', 'un'), t.ord::int
  from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) with ordinality as t(i, ord);

  return v_id;
end $$;
