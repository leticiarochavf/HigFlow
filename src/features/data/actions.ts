import { getSupabase } from "@/lib/supabase/client";
import { coordsDe, today } from "@/lib/format";
import type { Cliente, Contrato, Despesa, FinCategoria, FinTag, Funcionario, Item, Nf, OS, Pagamento, Servico, StatusOS, StatusRetorno } from "@/types/domain";
import { geocodificar } from "@/lib/geo";
import { fromItens } from "./mappers";

/** Tabelas (grupos) que a tela mantém em memória. */
export type DataKey =
  | "servicos" | "clientes" | "funcionarios" | "os" | "notas" | "contratos"
  | "despesas" | "fin" | "retornos" | "comissoes" | "pedidos";

let refreshHook: (keys: DataKey[]) => Promise<void> = async () => {};
export const setRefreshHook = (fn: (keys: DataKey[]) => Promise<void>) => { refreshHook = fn };

/** Erro do Supabase com o código original (42501 = sem permissão). */
export class DbError extends Error {
  code?: string;
  constructor(message: string, code?: string) { super(message); this.code = code }
}

const sb = () => getSupabase();
async function ok<T>(p: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new DbError(error.message, error.code);
  return data;
}
async function mut<T>(keys: DataKey[], fn: () => PromiseLike<T>): Promise<T> {
  const r = await fn();
  await refreshHook(keys);
  return r;
}

/* ---------- clientes ---------- */
export const saveCliente = async (id: string | undefined, c: Partial<Cliente>) => {
  // localização para a sugestão de datas por proximidade (grátis, não bloqueia o cadastro se falhar)
  const p = await geocodificar(c).catch(() => null);
  return mut(["clientes"], async () => {
    const row = {
      nome: String(c.nome || "").trim(), telefone: c.telefone || "", cpf: c.cpf || "", endereco: c.endereco || "", bairro: c.bairro || "",
      cidade: c.cidade || "", maps_url: c.mapsUrl || "", obs: c.obs || "",
      ...(p ? { lat: p.lat, lng: p.lng } : {}),
    };
    if (id) { await ok(sb().from("clientes").update(row).eq("id", id)); return id }
    const d = await ok(sb().from("clientes").insert(row).select("id").single());
    return (d as { id: string }).id;
  });
};
/** Localiza (lat/lng) os clientes já cadastrados que ainda não têm coordenadas. Respeita 1 consulta/s do OpenStreetMap. */
export const localizarClientes = (cs: Cliente[], progresso?: (feitos: number) => void) =>
  mut(["clientes"], async () => {
    let n = 0, achados = 0;
    for (const c of cs) {
      const p = await geocodificar(c).catch(() => null);
      if (p) { await ok(sb().from("clientes").update({ lat: p.lat, lng: p.lng }).eq("id", c.id)); achados++ }
      progresso?.(++n);
      await new Promise((r) => setTimeout(r, 1100));
    }
    return achados;
  });
/** Cadastra vários clientes de uma vez (importação de planilha), em lotes de 500. Devolve quantos entraram. */
export const importarClientes = (cs: Omit<Cliente, "id" | "criadoEm">[]) =>
  mut(["clientes"], async () => {
    const rows = cs.map((c) => {
      const dm = coordsDe(c.mapsUrl)?.split(",").map(Number);
      return {
        nome: c.nome.trim(), telefone: c.telefone, cpf: c.cpf || "", endereco: c.endereco, bairro: c.bairro, cidade: c.cidade,
        maps_url: c.mapsUrl, obs: c.obs, lat: dm ? dm[0] : null, lng: dm ? dm[1] : null,
      };
    });
    for (let i = 0; i < rows.length; i += 500) await ok(sb().from("clientes").insert(rows.slice(i, i + 500)));
    return rows.length;
  });
export const deleteCliente = (id: string) => mut(["clientes"], () => ok(sb().from("clientes").delete().eq("id", id)));

/* ---------- serviços ---------- */
export const saveServico = (id: string | undefined, s: Partial<Servico>) =>
  mut(["servicos"], async () => {
    const row = {
      nome: String(s.nome || "").trim().toLocaleUpperCase("pt-BR"), unidade: s.unidade || "un", preco: Math.max(0, Number(s.preco) || 0),
      retorno_meses: Number(s.retornoMeses) || 0, duracao_min: Number(s.duracaoMin) || 120, cor: s.cor || "verde", ativo: s.ativo !== false,
    };
    await ok(id ? sb().from("servicos").update(row).eq("id", id) : sb().from("servicos").insert(row));
  });
export const deleteServico = (id: string) => mut(["servicos"], () => ok(sb().from("servicos").delete().eq("id", id)));
export const seedServicos = (base: Array<[string, string, number, string]>) =>
  mut(["servicos"], () =>
    ok(sb().from("servicos").insert(base.map(([nome, unidade, retorno_meses, cor]) => ({ nome: nome.toLocaleUpperCase("pt-BR"), unidade, retorno_meses, cor, duracao_min: 120, ativo: true })))),
  );

/* ---------- funcionários e acesso ---------- */
export const saveFuncionario = (id: string | undefined, f: Partial<Funcionario>) =>
  mut(["funcionarios"], async () => {
    const row = {
      nome: String(f.nome || "").trim(), telefone: f.telefone || "", funcao: f.funcao || "", admissao: f.admissao || null,
      comissao_tipo: f.comissaoTipo || "pct", comissao_valor: Number(f.comissaoValor) || 0,
      papel: f.papel || "funcionario", ativo: f.ativo !== false, user_id: f.userId || null,
    };
    await ok(id ? sb().from("funcionarios").update(row).eq("id", id) : sb().from("funcionarios").insert(row));
  });
export const deleteFuncionario = (id: string) => mut(["funcionarios"], () => ok(sb().from("funcionarios").delete().eq("id", id)));

/** Libera o acesso de um pedido: liga a conta a uma ficha existente ou cria uma nova. */
export const liberarAcesso = (userId: string, fichaId: string | "__novo", papel: "funcionario" | "admin", nome: string, telefone: string) =>
  mut(["funcionarios", "pedidos"], async () => {
    if (fichaId === "__novo") {
      await ok(sb().from("funcionarios").insert({ nome: nome || "Novo funcionário", telefone, papel, user_id: userId }));
    } else {
      await ok(sb().from("funcionarios").update({ user_id: userId, papel }).eq("id", fichaId));
    }
    await ok(sb().from("pedidos_acesso").delete().eq("user_id", userId));
  });
export const recusarPedido = (userId: string) => mut(["pedidos"], () => ok(sb().from("pedidos_acesso").delete().eq("user_id", userId)));
export const pedirAcesso = (userId: string, nome: string, telefone: string) =>
  mut(["pedidos"], () => ok(sb().from("pedidos_acesso").upsert({ user_id: userId, nome, telefone, em: today() })));

/* ---------- despesas e comissões ---------- */
/** Lançamento manual (saída ou entrada) com 1 categoria e N tags. */
export const saveDespesa = (id: string | undefined, d: Partial<Despesa>) =>
  mut(["despesas"], async () => {
    const row = {
      descricao: String(d.descricao || "").trim(), tipo: d.tipo === "entrada" ? "entrada" : "saida",
      categoria_id: d.categoriaId || null, valor: Number(d.valor) || 0, data: d.data || today(),
    };
    const salvo = await ok(
      id ? sb().from("despesas").update(row).eq("id", id).select("id").single() : sb().from("despesas").insert(row).select("id").single(),
    );
    const did = (salvo as { id: string }).id;
    const tags = [...new Set(d.tagIds || [])];
    await ok(sb().from("despesa_tags").delete().eq("despesa_id", did));
    if (tags.length) await ok(sb().from("despesa_tags").insert(tags.map((tag_id) => ({ despesa_id: did, tag_id }))));
  });

/* ---------- categorias e tags do financeiro ---------- */
const nomeLimpo = (n?: string) => String(n || "").trim().replace(/\s+/g, " ");
export const saveFinCategoria = (id: string | undefined, c: Partial<FinCategoria>) =>
  mut(["fin"], async () => {
    const row = { nome: nomeLimpo(c.nome), tipo: c.tipo || "saida", arquivada: !!c.arquivada };
    await ok(id ? sb().from("fin_categorias").update(row).eq("id", id) : sb().from("fin_categorias").insert(row));
  });
export const saveFinTag = (id: string | undefined, t: Partial<FinTag>) =>
  mut(["fin"], async () => {
    const row = { nome: nomeLimpo(t.nome), arquivada: !!t.arquivada };
    await ok(id ? sb().from("fin_tags").update(row).eq("id", id) : sb().from("fin_tags").insert(row));
  });
/** Cria a tag na hora (no formulário do lançamento) e devolve o id. */
export const criarFinTag = (nome: string) =>
  mut(["fin"], async () => (await ok(sb().from("fin_tags").insert({ nome: nomeLimpo(nome) }).select("id").single()) as { id: string }).id);
export const deleteDespesa = (id: string) => mut(["despesas"], () => ok(sb().from("despesas").delete().eq("id", id)));
export const pagarComissao = (funcionarioId: string, mes: string, valor: number) =>
  mut(["comissoes"], () => ok(sb().from("comissoes").upsert({ funcionario_id: funcionarioId, mes, valor, pago_em: today() })));

/* ---------- contratos ---------- */
export const saveContrato = (id: string | undefined, c: Omit<Contrato, "id">) =>
  mut(["contratos"], async () => {
    const row = {
      cliente_id: c.clienteId, frequencia: c.frequencia, proxima_data: c.proximaData, hora: c.hora || null, forma: c.forma,
      obs: c.obs || "", ativo: c.ativo, itens: fromItens(c.itens), funcionario_ids: c.funcionarioIds, total: c.total,
    };
    await ok(id ? sb().from("contratos").update(row).eq("id", id) : sb().from("contratos").insert(row));
  });
export const deleteContrato = (id: string) => mut(["contratos"], () => ok(sb().from("contratos").delete().eq("id", id)));
/** Gera as OS dos contratos com visita nos próximos 7 dias. Devolve quantas foram criadas. */
export const gerarContratos = () => mut(["os", "contratos"], () => ok(sb().rpc("gerar_os_contratos")) as PromiseLike<number>);

/* ---------- ordens de serviço ---------- */
export type OSInput = Omit<OS, "id" | "numero" | "criadoEm" | "itens"> & { itens: Item[] };

export const saveOS = (id: string | undefined, o: OSInput) =>
  mut(["os"], async () => {
    const payload = {
      cliente_id: o.clienteId, data: o.data, hora: o.hora || "", duracao: o.duracao, status: o.status, desconto: Number(o.desconto) || 0,
      total: o.total, cor: o.cor || "", obs: o.obs || "", funcionario_ids: o.funcionarioIds, fechado_por: o.fechadoPor || "",
      pagamento_forma: o.pagamento.forma, pagamento_status: o.pagamento.status, pago_em: o.pagamento.pagoEm || "",
      valor_antecipado: Number(o.pagamento.antecipado) || 0,
      concluida_em: o.concluidaEm || "", contrato_id: o.contratoId || "",
      nf_numero: o.nf.numero, nf_serie: o.nf.serie, nf_emissao: o.nf.emissao || "", nf_link: o.nf.link,
    };
    return ok(sb().rpc("salvar_os", { p_id: id ?? null, p_os: payload, p_itens: fromItens(o.itens) })) as PromiseLike<string>;
  });

export type OSPatch = { data?: string; hora?: string; status?: StatusOS; concluidaEm?: string | null; pagamento?: Partial<Pagamento>; cor?: string; nf?: Nf };
export const patchOS = (id: string, p: OSPatch) =>
  mut(["os"], async () => {
    const row: Record<string, unknown> = {};
    if (p.data !== undefined) row.data = p.data;
    if (p.hora !== undefined) row.hora = p.hora;
    if (p.status !== undefined) row.status = p.status;
    if (p.concluidaEm !== undefined) row.concluida_em = p.concluidaEm;
    if (p.cor !== undefined) row.cor = p.cor;
    if (p.nf) {
      row.nf_numero = p.nf.numero.trim();
      row.nf_serie = p.nf.serie.trim();
      row.nf_emissao = p.nf.emissao || null;
      row.nf_link = p.nf.link.trim();
    }
    if (p.pagamento) {
      if (p.pagamento.forma !== undefined) row.pagamento_forma = p.pagamento.forma;
      if (p.pagamento.status !== undefined) row.pagamento_status = p.pagamento.status;
      if (p.pagamento.pagoEm !== undefined) row.pago_em = p.pagamento.pagoEm;
      if (p.pagamento.antecipado !== undefined) row.valor_antecipado = Number(p.pagamento.antecipado) || 0;
    }
    await ok(sb().from("ordens_servico").update(row).eq("id", id));
  });
export const deleteOS = (id: string) => mut(["os"], () => ok(sb().from("ordens_servico").delete().eq("id", id)));

export const addNota = (osId: string, texto: string, funcionarioId: string | null) =>
  mut(["notas"], () => ok(sb().from("os_notas").insert({ os_id: osId, texto, funcionario_id: funcionarioId, origem: "app" })));

/* ---------- retornos ---------- */
export const setRetorno = (clienteId: string, servicoId: string, osId: string, status: Exclude<StatusRetorno, "pendente">) =>
  mut(["retornos"], () => ok(sb().from("retornos").upsert({ cliente_id: clienteId, servico_id: servicoId, os_id: osId, status, em: today() })));
export const clearRetorno = (clienteId: string, servicoId: string, osId: string) =>
  mut(["retornos"], () => ok(sb().from("retornos").delete().eq("cliente_id", clienteId).eq("servico_id", servicoId).eq("os_id", osId)));
