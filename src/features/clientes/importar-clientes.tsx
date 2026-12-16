"use client";

import { useMemo, useState } from "react";
import { Field, Sheet } from "@/components/ui";
import { importarClientes } from "@/features/data/actions";
import { useData } from "@/features/data/data-provider";
import { useUI } from "@/features/ui/ui-provider";
import { digits, norm } from "@/lib/format";
import { lerPlanilha, type Tabela } from "@/lib/planilha";
import type { Cliente } from "@/types/domain";

type Campo = "" | "nome" | "telefone" | "cpf" | "endereco" | "numero" | "complemento" | "bairro" | "cidade" | "mapsUrl" | "obs";

const CAMPOS: [Campo, string][] = [
  ["", "Ignorar"], ["nome", "Nome"], ["telefone", "Telefone"], ["cpf", "CPF"], ["endereco", "Endereço (rua)"], ["numero", "Número"],
  ["complemento", "Complemento"], ["bairro", "Bairro"], ["cidade", "Cidade"], ["mapsUrl", "Link do Maps"], ["obs", "Observações"],
];

/** Nomes de coluna comuns em outros sistemas → campo do HigFlow. */
const APELIDOS: [Campo, RegExp][] = [
  ["nome", /^(nome|cliente|nome do cliente|nome completo|razao social|nome\/razao social)$/],
  ["cpf", /(^cpf|cpf$)/],
  ["telefone", /(telefone|fone|celular|whats|^tel\b|^contato$)/],
  ["mapsUrl", /(maps|localiza|link|^url$)/],
  ["numero", /^(n|no|nº|n°|num|numero)$/],
  ["complemento", /^(compl|complemento)$/],
  ["endereco", /(endereco|logradouro|^rua$)/],
  ["bairro", /^bairro$/],
  ["cidade", /^(cidade|municipio)$/],
  ["obs", /(obs|anota|nota)/],
];

function adivinhar(cab: string[]): Campo[] {
  const usados = new Set<Campo>();
  return cab.map((h) => {
    const n = norm(h).replace(/[.:]/g, "").trim();
    const achado = APELIDOS.find(([c, re]) => re.test(n) && (c === "obs" || c === "telefone" || !usados.has(c)))?.[0] || "";
    if (achado) usados.add(achado);
    return achado;
  });
}

type Novo = Omit<Cliente, "id" | "criadoEm">;

function montar(linhas: Tabela, map: Campo[], cab: string[], cidadePadrao: string): Novo[] {
  return linhas.map((l) => {
    const pega = (c: Campo) => map.flatMap((m, i) => (m === c && l[i] ? [l[i]] : []));
    const rua = pega("endereco").join(" ");
    const num = pega("numero").join(" ");
    const comp = pega("complemento").join(" ");
    const obs = map.flatMap((m, i) => (m === "obs" && l[i] ? [pega("obs").length > 1 ? `${cab[i]}: ${l[i]}` : l[i]] : []));
    return {
      nome: pega("nome").join(" ").replace(/\s+/g, " ").trim(),
      telefone: pega("telefone").join(" / "),
      cpf: pega("cpf")[0] || "",
      endereco: [rua && num ? `${rua}, ${num}` : rua || (num ? `nº ${num}` : ""), comp].filter(Boolean).join(" - "),
      bairro: pega("bairro").join(" "),
      cidade: pega("cidade").join(" ") || cidadePadrao.trim(),
      mapsUrl: pega("mapsUrl")[0] || "",
      obs: obs.join("\n"),
    };
  });
}

export function ImportarClientes() {
  const { data } = useData();
  const { run, closeM, toast } = useUI();
  const [arq, setArq] = useState("");
  const [tab, setTab] = useState<Tabela>([]);
  const [map, setMap] = useState<Campo[]>([]);
  const [cidade, setCidade] = useState("Criciúma");
  const [err, setErr] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function abrir(f: File | undefined) {
    setErr(""); setTab([]); setMap([]);
    if (!f) return;
    try {
      const t = await lerPlanilha(f);
      if (t.length < 2) return setErr("A planilha precisa ter uma linha de títulos e pelo menos um cliente.");
      setArq(f.name); setTab(t); setMap(adivinhar(t[0]));
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : "Não consegui ler o arquivo.");
    }
  }

  const cab = tab[0] || [];
  const r = useMemo(() => {
    const todos = montar(tab.slice(1), map, cab, cidade);
    const tels = new Set(data.clientes.map((c) => digits(c.telefone)).filter((t) => t.length >= 10));
    const nomes = new Set(data.clientes.map((c) => norm(c.nome).trim()));
    const novos: Novo[] = [];
    let semNome = 0, repetidos = 0;
    for (const c of todos) {
      if (!c.nome) { semNome++; continue }
      const t = digits(c.telefone), n = norm(c.nome);
      if ((t.length >= 10 && tels.has(t)) || nomes.has(n)) { repetidos++; continue }
      if (t.length >= 10) tels.add(t);
      nomes.add(n);
      novos.push(c);
    }
    return { novos, semNome, repetidos };
  }, [tab, map, cab, cidade, data.clientes]);

  async function importar() {
    if (!map.includes("nome")) return setErr("Escolha qual coluna é o Nome.");
    if (!r.novos.length) return setErr("Nenhum cliente novo para importar.");
    setSalvando(true);
    try {
      const n = await run(() => importarClientes(r.novos));
      toast(`${n} clientes importados. Use "Localizar endereços" para a sugestão por proximidade.`);
      closeM();
    } catch {
      setSalvando(false);
    }
  }

  return (
    <Sheet
      title="Importar clientes"
      footer={<>
        <button className="btn" onClick={closeM}>Cancelar</button>
        <button className="btn pri" onClick={importar} disabled={!tab.length || salvando}>
          {salvando ? "Importando…" : tab.length ? `Importar ${r.novos.length}` : "Importar"}
        </button>
      </>}
    >
      <div className="f">
        <Field label="Planilha (Excel .xlsx ou CSV)" hint="A 1ª linha deve ter os títulos das colunas (Nome, Telefone, Endereço…). Só a 1ª aba é lida.">
          <input id="imp-arq" type="file" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => abrir(e.target.files?.[0])} />
        </Field>
        {err && <div className="note">{err}</div>}
        {tab.length > 0 && (
          <>
            <div className="small muted">{arq}: {tab.length - 1} linhas. Confira de onde vem cada informação:</div>
            {cab.map((h, i) => (
              <Field key={i} label={h || `Coluna ${i + 1}`} hint={tab[1]?.[i] ? `ex.: ${tab[1][i]}` : undefined}>
                  <select value={map[i] || ""} onChange={(e) => setMap(map.map((m, j) => (j === i ? (e.target.value as Campo) : m)))}>
                    {CAMPOS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </Field>
            ))}
            {!map.includes("cidade") && (
              <Field label="Cidade (a planilha não tem)"><input id="imp-cid" value={cidade} onChange={(e) => setCidade(e.target.value)} /></Field>
            )}
            <div className="card" style={{ padding: 12 }}>
              <b>{r.novos.length} clientes novos</b>
              {r.repetidos > 0 && <div className="small muted">{r.repetidos} já cadastrados (mesmo nome ou telefone) serão pulados.</div>}
              {r.semNome > 0 && <div className="small muted">{r.semNome} linhas sem nome serão puladas.</div>}
              {r.novos.slice(0, 3).map((c, i) => (
                <div className="small" key={i} style={{ marginTop: 6 }}>
                  {c.nome} · {[c.telefone, c.endereco, c.bairro, c.cidade].filter(Boolean).join(" · ")}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
