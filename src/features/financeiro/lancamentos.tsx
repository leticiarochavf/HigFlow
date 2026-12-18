"use client";

import { useEffect, useState } from "react";
import { I } from "@/components/icons";
import { Empty } from "@/components/ui";
import { useData } from "@/features/data/data-provider";
import { useUI } from "@/features/ui/ui-provider";
import { baixarCsv } from "@/lib/csv";
import { addDays, addMonths, brl, fmtDC, today } from "@/lib/format";
import type { Despesa } from "@/types/domain";

const OS_CAT = "__os";

type Linha = {
  key: string; data: string; descricao: string; tipo: Despesa["tipo"]; cat: string; tags: string[]; valor: number;
  abrir: () => void;
};

/** Lista de lançamentos com filtros (período, tipo, categoria, tags) e totais do que está filtrado. */
export function Lancamentos({ m, dia }: { m: string; dia?: string | null }) {
  const { d, data } = useData();
  const { openM } = useUI();
  const fimMes = (k: string) => addDays(addMonths(k + "-01", 1), -1);
  const [de, setDe] = useState(dia || m + "-01");
  const [ate, setAte] = useState(dia || fimMes(m));
  const [tipo, setTipo] = useState<"" | Despesa["tipo"]>("");
  const [cat, setCat] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  useEffect(() => { setDe(dia || m + "-01"); setAte(dia || fimMes(m)) }, [m, dia]); // eslint-disable-line react-hooks/exhaustive-deps

  const catNome: Record<string, string> = Object.fromEntries(data.finCategorias.map((c) => [c.id, c.nome]));
  const tagNome: Record<string, string> = Object.fromEntries(data.finTags.map((t) => [t.id, t.nome]));
  const noPer = (s: string | null | undefined) => { const x = String(s || "").slice(0, 10); return !!x && (!de || x >= de) && (!ate || x <= ate) };

  const linhas: Linha[] = [];
  for (const x of data.despesas) {
    if (!noPer(x.data) || (tipo && x.tipo !== tipo)) continue;
    if (cat === OS_CAT || (cat && x.categoriaId !== cat)) continue;
    if (tags.some((t) => !x.tagIds.includes(t))) continue;
    linhas.push({
      key: x.id, data: x.data, descricao: x.descricao, tipo: x.tipo, cat: (x.categoriaId && catNome[x.categoriaId]) || "Sem categoria",
      tags: x.tagIds.map((t) => tagNome[t]).filter(Boolean), valor: x.valor || 0, abrir: () => openM("despForm", { x }),
    });
  }
  // recebimentos de OS entram como entrada (sem tags), na categoria fixa "Serviços (OS)"
  if (tipo !== "saida" && !tags.length && (!cat || cat === OS_CAT)) {
    for (const o of d.os) {
      if (o.pagamento.status !== "pago" || !noPer(o.pagamento.pagoEm)) continue;
      linhas.push({
        key: "os" + o.id, data: String(o.pagamento.pagoEm).slice(0, 10), descricao: `OS #${o.numero} · ${d.cli[o.clienteId]?.nome || "Cliente"}`,
        tipo: "entrada", cat: "Serviços (OS)", tags: [], valor: o.total || 0, abrir: () => openM("osView", { id: o.id }),
      });
    }
  }
  linhas.sort((a, b) => b.data.localeCompare(a.data));

  const ent = linhas.filter((l) => l.tipo === "entrada").reduce((a, l) => a + l.valor, 0);
  const sai = linhas.filter((l) => l.tipo === "saida").reduce((a, l) => a + l.valor, 0);
  const porCat: Record<string, { e: number; s: number }> = {};
  for (const l of linhas) { const c = (porCat[l.cat] ||= { e: 0, s: 0 }); if (l.tipo === "entrada") c.e += l.valor; else c.s += l.valor }
  const cats = Object.entries(porCat).sort((a, b) => b[1].s + b[1].e - (a[1].s + a[1].e));

  const tagsVis = data.finTags.filter((t) => !t.arquivada || tags.includes(t.id));
  const marcar = (id: string) => setTags(tags.includes(id) ? tags.filter((t) => t !== id) : [...tags, id]);
  const filtrando = !!(tipo || cat || tags.length);
  const limpar = () => { setTipo(""); setCat(""); setTags([]) };

  function atalho(k: "mes" | "passado" | "ano" | "tudo") {
    const t = today(), mm = t.slice(0, 7);
    if (k === "mes") { setDe(mm + "-01"); setAte(fimMes(mm)) }
    if (k === "passado") { const p = addMonths(mm + "-01", -1).slice(0, 7); setDe(p + "-01"); setAte(fimMes(p)) }
    if (k === "ano") { setDe(t.slice(0, 4) + "-01-01"); setAte(t) }
    if (k === "tudo") { setDe(""); setAte("") }
  }
  function exportar() {
    baixarCsv(`lancamentos-${de || "inicio"}-a-${ate || "hoje"}.csv`, [
      ["Data", "Tipo", "Descrição", "Categoria", "Tags", "Valor"],
      ...linhas.map((l) => [fmtDC(l.data), l.tipo === "entrada" ? "Entrada" : "Saída", l.descricao, l.cat, l.tags.join(", "), l.valor.toFixed(2).replace(".", ",")]),
    ]);
  }

  return (
    <section className="sec">
      <div className="sec-h">
        <h2>Lançamentos</h2>
        <div className="acts">
          <button className="btn sm" onClick={() => openM("finCats")}>Categorias e tags</button>
          <button className="btn sm" onClick={exportar} disabled={!linhas.length}>CSV</button>
          <button className="btn sm" onClick={() => openM("despForm", { m, tipo: "entrada" })}>{I.plus} Entrada</button>
          <button className="btn sm pri" onClick={() => openM("despForm", { m })}>{I.plus} Despesa</button>
        </div>
      </div>

      <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="fr">
          <label className="fl">De<input id="lc-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
          <label className="fl">Até<input id="lc-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
          <label className="fl">Tipo
            <select id="lc-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
              <option value="">Entradas e saídas</option>
              <option value="saida">Só saídas</option>
              <option value="entrada">Só entradas</option>
            </select>
          </label>
          <label className="fl">Categoria
            <select id="lc-cat" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">Todas</option>
              <option value={OS_CAT}>Serviços (OS)</option>
              {data.finCategorias.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.arquivada ? " (arquivada)" : ""}</option>)}
            </select>
          </label>
        </div>
        <div className="chips">
          <button className="chip" onClick={() => atalho("mes")}>Este mês</button>
          <button className="chip" onClick={() => atalho("passado")}>Mês passado</button>
          <button className="chip" onClick={() => atalho("ano")}>Este ano</button>
          <button className="chip" onClick={() => atalho("tudo")}>Todo o período</button>
        </div>
        {tagsVis.length > 0 && (
          <div className="chips" role="group" aria-label="Filtrar por tag">
            <span className="lbl" style={{ alignSelf: "center" }}>Tags:</span>
            {tagsVis.map((t) => <button key={t.id} className="chip" aria-pressed={tags.includes(t.id)} onClick={() => marcar(t.id)}>#{t.nome}</button>)}
          </div>
        )}
        {filtrando && <div><button className="btn sm" onClick={limpar}>Limpar filtros</button></div>}
      </div>

      <div className="kpis">
        <div className="card kpi"><span className="lbl">Entradas</span><span className="v">{brl(ent)}</span><span className="d">no filtro</span></div>
        <div className="card kpi"><span className="lbl">Saídas</span><span className="v">{brl(sai)}</span><span className="d">no filtro</span></div>
        <div className="card kpi hl"><span className="lbl">Saldo</span><span className="v" style={{ color: ent - sai < 0 ? "var(--danger)" : undefined }}>{brl(ent - sai)}</span><span className="d">entradas − saídas</span></div>
        <div className="card kpi"><span className="lbl">Lançamentos</span><span className="v">{linhas.length}</span><span className="d">{de ? fmtDC(de) : "início"} a {ate ? fmtDC(ate) : "hoje"}</span></div>
      </div>

      {linhas.length ? (
        <div className="grid2">
          <div className="card list">
            {linhas.map((l) => (
              <button key={l.key} className="row" onClick={l.abrir}>
                <div className="main">
                  <div className="t">{l.descricao}</div>
                  <div className="s">{l.cat} · {fmtDC(l.data)}{l.tags.length ? " · " + l.tags.map((t) => "#" + t).join(" ") : ""}</div>
                </div>
                <div className="r"><span className="num" style={{ fontWeight: 700, color: l.tipo === "entrada" ? "var(--green)" : undefined }}>{l.tipo === "entrada" ? "+" : "−"} {brl(l.valor)}</span></div>
              </button>
            ))}
          </div>
          <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 6, alignSelf: "start" }}>
            <span className="lbl">Por categoria</span>
            {cats.map(([k, v]) => (
              <div className="sec-h small" key={k}>
                <span>{k}</span>
                <b className="num">{v.e ? <span style={{ color: "var(--green)" }}>+ {brl(v.e)}</span> : null}{v.e && v.s ? " / " : ""}{v.s ? "− " + brl(v.s) : null}</b>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="card"><Empty title="Nenhum lançamento" text={filtrando ? "Nada com esses filtros neste período." : "Lance combustível, produtos, manutenção e outras saídas ou entradas."} /></div>
      )}
    </section>
  );
}
