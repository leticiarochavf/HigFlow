"use client";

import { I } from "@/components/icons";
import { useData } from "@/features/data/data-provider";
import { useUI } from "@/features/ui/ui-provider";
import { addDays, firstName, parseYmd, rotasDia, today } from "@/lib/format";

/** Próximo dia de trabalho: amanhã, pulando domingo. */
export const diaAlvo = (t = today()) => {
  const a = addDays(t, 1);
  return parseYmd(a).getDay() === 0 ? addDays(t, 2) : a;
};

const diaTxt = (s: string) =>
  parseYmd(s).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });

/**
 * Cartão do admin no Painel com os serviços do próximo dia útil e a rota do dia.
 * (Antes era um popup; agora fica sempre visível na coluna da direita.)
 */
export function LembretesAmanha() {
  const { d, role } = useData();
  const { openM } = useUI();
  const dia = diaAlvo();
  if (role.r !== "admin") return null;

  const lista = d.os
    .filter((o) => o.data === dia && o.status !== "cancelada")
    .sort((a, b) => (a.hora || "99").localeCompare(b.hora || "99"));
  const rota = rotasDia(lista.map((o) => d.cli[o.clienteId]).filter(Boolean));
  const titulo = diaTxt(dia);

  return (
    <section className="card amanha" aria-label={"Agenda de " + titulo}>
      <div className="sec-h">
        <h2 style={{ fontSize: "1.05rem" }}>{titulo[0].toUpperCase() + titulo.slice(1)}</h2>
        <span className="small muted">{lista.length ? `${lista.length} serviço${lista.length === 1 ? "" : "s"}` : "agenda livre"}</span>
      </div>
      {lista.length === 0 && <div className="small muted">Nada agendado ainda.</div>}
      {lista.map((o) => {
        const c = d.cli[o.clienteId];
        const eq = o.funcionarioIds.map((i) => firstName(d.func[i]?.nome)).filter(Boolean).join(", ");
        return (
          <button
            key={o.id}
            className="ln"
            style={{ textAlign: "left", background: "none", border: 0, padding: 0, cursor: "pointer", color: "inherit" }}
            onClick={() => openM("osView", { id: o.id })}
          >
            <b>{o.hora ? o.hora.slice(0, 5) : "—"}</b>
            {c?.nome || "Cliente removido"}
            {c?.bairro ? <span className="muted"> · {c.bairro}</span> : null}
            {eq ? <span className="muted"> · {eq}</span> : <span style={{ color: "var(--danger)", fontWeight: 600 }}> · sem técnico</span>}
          </button>
        );
      })}
      {rota.links.map((u, i) => <a key={u} className="btn" href={u} target="_blank" rel="noopener noreferrer">{I.pin} Ver rota no Maps{rota.links.length > 1 ? ` (parte ${i + 1}/${rota.links.length})` : ""}</a>)}
          {rota.semEndereco > 0 && <span className="hint">{rota.semEndereco} cliente(s) sem endereço ficaram fora da rota.</span>}
    </section>
  );
}
