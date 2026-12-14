"use client";

import { useEffect, useState } from "react";
import { I } from "@/components/icons";
import { useData } from "@/features/data/data-provider";
import { useUI } from "@/features/ui/ui-provider";
import { addDays, firstName, parseYmd, rotaDia, today } from "@/lib/format";

/** Próximo dia de trabalho: amanhã, pulando domingo. */
export const diaAlvo = (t = today()) => {
  const a = addDays(t, 1);
  return parseYmd(a).getDay() === 0 ? addDays(t, 2) : a;
};

const diaTxt = (s: string) =>
  parseYmd(s).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });

/**
 * Popup do admin com todos os serviços do próximo dia útil.
 * Abre sozinho ao entrar no Painel, uma vez por dia neste navegador.
 */
export function LembretesAmanha() {
  const { d, role } = useData();
  const { openM } = useUI();
  const dia = diaAlvo();
  const chave = "higflow:popup-amanha:" + dia;
  const [aberto, setAberto] = useState(false);

  const lista = d.os
    .filter((o) => o.data === dia && o.status !== "cancelada")
    .sort((a, b) => (a.hora || "99").localeCompare(b.hora || "99"));
  const admin = role.r === "admin";

  useEffect(() => {
    if (!admin || !lista.length) return;
    try { if (localStorage.getItem(chave)) return } catch { /* sem storage */ }
    setAberto(true);
  }, [admin, lista.length, chave]);

  useEffect(() => {
    if (!aberto) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") fechar() };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  if (!aberto || !admin) return null;

  function fechar() {
    try { localStorage.setItem(chave, "1") } catch { /* sem storage */ }
    setAberto(false);
  }
  const rota = rotaDia(lista.map((o) => d.cli[o.clienteId]).filter(Boolean));
  const titulo = `Agenda de ${diaTxt(dia)}`;

  return (
    <div className="ov" onClick={(e) => { if (e.target === e.currentTarget) fechar() }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={titulo}>
        <header className="sh-h">
          <h2>{titulo}</h2>
          <button className="icon-btn" onClick={fechar} aria-label="Fechar">{I.x}</button>
        </header>
        <div className="sh-b" style={{ gap: 0, padding: 0 }}>
          <div className="day-h">{lista.length} serviço{lista.length === 1 ? "" : "s"} agendado{lista.length === 1 ? "" : "s"}</div>
          {lista.map((o) => {
            const c = d.cli[o.clienteId];
            const eq = o.funcionarioIds.map((i) => firstName(d.func[i]?.nome)).filter(Boolean).join(", ");
            return (
              <button
                key={o.id}
                className="row"
                style={{ display: "flex", gap: 12, alignItems: "flex-start", textAlign: "left", width: "100%", padding: "12px 18px", background: "none", border: 0, borderBottom: "1px solid var(--line)", cursor: "pointer" }}
                onClick={() => { fechar(); openM("osView", { id: o.id }) }}
              >
                <b style={{ minWidth: 48 }}>{o.hora ? o.hora.slice(0, 5) : "—"}</b>
                <span>
                  <b>{c?.nome || "Cliente removido"}</b>
                  <span className="small muted" style={{ display: "block" }}>
                    {[c?.bairro, o.itens.map((i) => i.nome).join(", ")].filter(Boolean).join(" · ")}
                  </span>
                  <span className="small" style={{ display: "block" }}>{eq ? "Equipe: " + eq : "Sem técnico definido"}</span>
                </span>
              </button>
            );
          })}
        </div>
        <footer className="sh-f">
          {rota && <a className="btn" href={rota} target="_blank" rel="noopener noreferrer">{I.pin} Rota no Maps</a>}
          <button className="btn pri" onClick={fechar}>{I.check} Entendi</button>
        </footer>
      </div>
    </div>
  );
}
