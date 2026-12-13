-- Localização dos clientes para sugerir datas por proximidade (HigFlow)
alter table public.clientes add column if not exists lat double precision;
alter table public.clientes add column if not exists lng double precision;
