"use client";

import { useState } from "react";
import { Confirm, Field, Sheet } from "@/components/ui";
import { criarFinTag, deleteDespesa, saveDespesa } from "@/features/data/actions";
import { useData } from "@/features/data/data-provider";
import { useUI } from "@/features/ui/ui-provider";
import { mk, today } from "@/lib/format";
import type { Despesa } from "@/types/domain";

export function DespForm({ x, m, tipo }: { x?: Despesa; m?: string; tipo?: Despesa["tipo"] }) {
  const { data } = useData();
  const { run, closeM } = useUI();
  const [f, setF] = useState(() => ({
    descricao: x?.descricao || "",
    tipo: (x?.tipo || tipo || "saida") as Despesa["tipo"],
    categoriaId: x?.categoriaId || "",
    tagIds: x?.tagIds || ([] as string[]),
    valor: x ? String(x.valor) : "",
    data: x?.data || (m && m !== mk(today()) ? m + "-01" : today()),
  }));
  const [novaTag, setNovaTag] = useState("");
  const [err, setErr] = useState("");
  const s = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  // arquivadas somem do formulário, menos a que o lançamento já usa
  const cats = data.finCategorias.filter(
    (c) => c.id === f.categoriaId || (!c.arquivada && (c.tipo === "ambos" || c.tipo === f.tipo)),
  );
  const tags = data.finTags.filter((t) => !t.arquivada || f.tagIds.includes(t.id));
  const semCat = data.finCategorias.find((c) => c.nome.toLowerCase() === "sem categoria");

  function marcar(id: string) {
    s("tagIds", f.tagIds.includes(id) ? f.tagIds.filter((t) => t !== id) : [...f.tagIds, id]);
  }
  async function addTag() {
    const nome = novaTag.trim();
    if (!nome) return;
    const ja = data.finTags.find((t) => t.nome.toLowerCase() === nome.toLowerCase());
    if (ja) { if (!f.tagIds.includes(ja.id)) marcar(ja.id); setNovaTag(""); return }
    try {
      const id = await run(() => criarFinTag(nome), "Tag criada");
      setF((p) => ({ ...p, tagIds: [...p.tagIds, id] }));
      setNovaTag("");
    } catch {}
  }

  async function salvar() {
    if (!f.descricao.trim()) return setErr("Descreva o lançamento.");
    if (!(+f.valor > 0)) return setErr("Informe o valor.");
    const categoriaId = f.categoriaId || semCat?.id || null;
    try {
      await run(() => saveDespesa(x?.id, { ...f, categoriaId, valor: +f.valor }), x ? "Lançamento atualizado" : "Lançamento salvo");
      closeM();
    } catch {}
  }

  return (
    <Sheet
      title={x ? "Editar lançamento" : f.tipo === "entrada" ? "Nova entrada" : "Nova despesa"}
      footer={<><button className="btn" onClick={closeM}>Cancelar</button><button className="btn pri" onClick={salvar}>Salvar</button></>}
    >
      <div className="f">
        <div className="chips" role="group" aria-label="Tipo">
          <button type="button" className="chip" aria-pressed={f.tipo === "saida"} onClick={() => s("tipo", "saida")}>Saída (despesa)</button>
          <button type="button" className="chip" aria-pressed={f.tipo === "entrada"} onClick={() => s("tipo", "entrada")}>Entrada</button>
        </div>
        <Field label="Descrição">
          <input id="d-desc" placeholder={f.tipo === "entrada" ? "Ex.: Venda de produto avulso" : "Ex.: Gasolina da Fiorino"} value={f.descricao} onChange={(e) => s("descricao", e.target.value)} />
        </Field>
        <div className="fr">
          <Field label="Categoria">
            <select id="d-cat" value={f.categoriaId} onChange={(e) => s("categoriaId", e.target.value)}>
              <option value="">Sem categoria</option>
              {cats.filter((c) => c.id !== semCat?.id).map((c) => <option key={c.id} value={c.id}>{c.nome}{c.arquivada ? " (arquivada)" : ""}</option>)}
            </select>
          </Field>
          <Field label="Valor (R$)"><input id="d-val" type="number" inputMode="decimal" min="0" step="0.01" value={f.valor} onChange={(e) => s("valor", e.target.value)} /></Field>
          <Field label="Data"><input id="d-data" type="date" value={f.data} onChange={(e) => s("data", e.target.value)} /></Field>
        </div>
        <div className="fl">
          <span>Tags</span>
          {tags.length > 0 && (
            <div className="chips" role="group" aria-label="Tags">
              {tags.map((t) => (
                <button key={t.id} type="button" className="chip" aria-pressed={f.tagIds.includes(t.id)} onClick={() => marcar(t.id)}>#{t.nome}</button>
              ))}
            </div>
          )}
          <div className="acts">
            <input id="d-tag-nova" placeholder="Nova tag (ex.: gasolina, Fiorino)" value={novaTag} onChange={(e) => setNovaTag(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag() } }} style={{ flex: 1, minWidth: 0 }} />
            <button type="button" className="btn sm" onClick={addTag} disabled={!novaTag.trim()}>Criar tag</button>
          </div>
        </div>
        {err && <div className="note">{err}</div>}
        {x && <div><Confirm ask="Excluir lançamento?" onYes={() => run(() => deleteDespesa(x.id), "Lançamento excluído").then(closeM)} /></div>}
      </div>
    </Sheet>
  );
}
