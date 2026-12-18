"use client";

import { useState } from "react";
import { Sheet } from "@/components/ui";
import { saveFinCategoria, saveFinTag } from "@/features/data/actions";
import { useData } from "@/features/data/data-provider";
import { useUI } from "@/features/ui/ui-provider";
import type { FinCategoria, FinTag } from "@/types/domain";

const TIPOS: Record<FinCategoria["tipo"], string> = { saida: "Saída", entrada: "Entrada", ambos: "Entrada e saída" };

/** Admin cria, renomeia e arquiva categorias e tags do financeiro. */
export function FinCats() {
  const { data } = useData();
  const { closeM } = useUI();
  const [aba, setAba] = useState<"cat" | "tag">("cat");
  const [verArq, setVerArq] = useState(false);
  const lista = (aba === "cat" ? data.finCategorias : data.finTags).filter((x) => verArq || !x.arquivada);
  const usos = (id: string) =>
    data.despesas.filter((d) => (aba === "cat" ? d.categoriaId === id : d.tagIds.includes(id))).length;

  return (
    <Sheet title="Categorias e tags" footer={<button className="btn" onClick={closeM}>Fechar</button>}>
      <div className="f">
        <div className="chips" role="group" aria-label="Mostrar">
          <button type="button" className="chip" aria-pressed={aba === "cat"} onClick={() => setAba("cat")}>Categorias</button>
          <button type="button" className="chip" aria-pressed={aba === "tag"} onClick={() => setAba("tag")}>Tags</button>
        </div>
        <span className="small muted">
          {aba === "cat"
            ? "Cada lançamento tem 1 categoria (ex.: Combustível). Arquivar tira dos formulários, mas os lançamentos antigos e os filtros continuam com ela."
            : "Tags são marcadores livres; um lançamento pode ter várias (ex.: #gasolina #Fiorino)."}
        </span>
        <NovoItem key={aba} aba={aba} />
        <div className="card list">
          {lista.map((x) => <Linha key={x.id} aba={aba} x={x} n={usos(x.id)} />)}
          {!lista.length && <div className="row"><span className="muted small">Nada cadastrado ainda.</span></div>}
        </div>
        <label className="small" style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={verArq} onChange={(e) => setVerArq(e.target.checked)} style={{ width: "auto" }} /> Mostrar arquivadas
        </label>
      </div>
    </Sheet>
  );
}

function NovoItem({ aba }: { aba: "cat" | "tag" }) {
  const { data } = useData();
  const { run, toast } = useUI();
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<FinCategoria["tipo"]>("saida");
  async function criar() {
    const n = nome.trim();
    if (!n) return;
    const lista = aba === "cat" ? data.finCategorias : data.finTags;
    if (lista.some((x) => x.nome.toLowerCase() === n.toLowerCase())) return toast("Já existe com esse nome.", "err");
    try {
      await run(() => (aba === "cat" ? saveFinCategoria(undefined, { nome: n, tipo }) : saveFinTag(undefined, { nome: n })), aba === "cat" ? "Categoria criada" : "Tag criada");
      setNome("");
    } catch {}
  }
  return (
    <div className="acts">
      <input id="fc-novo" placeholder={aba === "cat" ? "Nova categoria (ex.: Combustível)" : "Nova tag (ex.: gasolina)"} value={nome}
        onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") criar() }} style={{ flex: 1, minWidth: 0 }} />
      {aba === "cat" && (
        <select id="fc-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as FinCategoria["tipo"])} style={{ width: "auto" }}>
          {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      )}
      <button className="btn sm pri" onClick={criar} disabled={!nome.trim()}>Criar</button>
    </div>
  );
}

function Linha({ aba, x, n }: { aba: "cat" | "tag"; x: FinCategoria | FinTag; n: number }) {
  const { run } = useUI();
  const [edit, setEdit] = useState(false);
  const [nome, setNome] = useState(x.nome);
  const [tipo, setTipo] = useState<FinCategoria["tipo"]>("tipo" in x ? x.tipo : "saida");
  const salvar = (p: Partial<FinCategoria>, msg: string) =>
    run(() => (aba === "cat" ? saveFinCategoria(x.id, { ...x, ...p }) : saveFinTag(x.id, { ...x, ...p })), msg).then(() => setEdit(false)).catch(() => {});

  if (edit) {
    return (
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <input value={nome} onChange={(e) => setNome(e.target.value)} style={{ flex: 1, minWidth: 140 }} aria-label="Nome" />
        {aba === "cat" && (
          <select value={tipo} onChange={(e) => setTipo(e.target.value as FinCategoria["tipo"])} style={{ width: "auto" }} aria-label="Tipo">
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        )}
        <button className="btn sm pri" disabled={!nome.trim()} onClick={() => salvar({ nome, tipo }, "Salvo")}>Salvar</button>
        <button className="btn sm" onClick={() => { setEdit(false); setNome(x.nome) }}>Cancelar</button>
      </div>
    );
  }
  return (
    <div className="row">
      <div className="main">
        <div className="t">{aba === "tag" ? "#" : ""}{x.nome}{x.arquivada && <span className="muted small"> · arquivada</span>}</div>
        <div className="s">{"tipo" in x ? TIPOS[x.tipo] + " · " : ""}{n} lançamento{n === 1 ? "" : "s"}</div>
      </div>
      <div className="r acts">
        <button className="btn sm" onClick={() => setEdit(true)}>Editar</button>
        <button className="btn sm" onClick={() => salvar({ arquivada: !x.arquivada }, x.arquivada ? "Desarquivada" : "Arquivada")}>{x.arquivada ? "Desarquivar" : "Arquivar"}</button>
      </div>
    </div>
  );
}
