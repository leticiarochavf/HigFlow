-- CPF do cliente (opcional) (HigFlow)
alter table public.clientes add column if not exists cpf text not null default '';
