-- Técnico pode remarcar (data/hora) as próprias OS arrastando na agenda.
-- A política os_func_upd continua limitando o UPDATE às OS em que ele está escalado.
create or replace function public.os_func_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare livres text[] := array['status','pagamento_forma','pagamento_status','pago_em','concluida_em','data','hora'];
begin
  if public.is_admin() then return new; end if;
  if (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres) then
    raise exception 'sem permissao para alterar esta OS' using errcode = '42501';
  end if;
  return new;
end $$;
