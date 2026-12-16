-- Nomes de serviços em maiúsculo (pedido do Pedro, 16/12/2026)
update public.servicos set nome = upper(nome) where nome <> upper(nome);
