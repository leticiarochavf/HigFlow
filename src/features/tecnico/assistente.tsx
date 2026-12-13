"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { I } from "@/components/icons";
import { Sheet } from "@/components/ui";
import { addNota, patchOS } from "@/features/data/actions";
import { useData } from "@/features/data/data-provider";
import { useUI } from "@/features/ui/ui-provider";
import { FORMAS, STATUS, brl, fmtDC, numOS, today } from "@/lib/format";
import type { OS } from "@/types/domain";

/**
 * Assistente guiado do técnico: um chat com botões, sem IA e sem custo.
 * Só oferece as OS em que o técnico está escalado e só as ações liberadas a ele
 * (iniciar, concluir, registrar pagamento, anotar). Toda gravação pede confirmação.
 */

type Passo =
  | { p: "escolher" }
  | { p: "menu" }
  | { p: "forma" }
  | { p: "confPg"; forma: string }
  | { p: "confConcluir" }
  | { p: "perguntaPg" }
  | { p: "nota" };

type Msg = { de: "bot" | "eu"; txt: ReactNode };

// Web Speech API (Chrome/Android): ditado grátis, direto no navegador
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reconhecedor = any;
function criarReconhecedor(): Reconhecedor | null {
  if (typeof window === "undefined") return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  const C = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!C) return null;
  const r = new C();
  r.lang = "pt-BR";
  r.interimResults = false;
  r.continuous = false;
  return r;
}

export function Assistente() {
  const { data, d, role } = useData();
  const { run } = useUI();
  const [osId, setOsId] = useState<string | null>(null);
  const [passo, setPasso] = useState<Passo>({ p: "escolher" });
  const [log, setLog] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [busy, setBusy] = useState(false);
  const [ouvindo, setOuvindo] = useState(false);
  const rec = useRef<Reconhecedor | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  const f = role.r === "func" || role.r === "admin" ? role.f ?? null : null;
  const t = today();
  // só as OS do próprio técnico: hoje, atrasadas em aberto e concluídas ainda sem pagamento
  const minhas = f
    ? data.os
        .filter((o) => o.funcionarioIds.includes(f.id) && o.status !== "cancelada")
        .filter((o) => o.data === t || (o.data < t && (o.status !== "concluida" || o.pagamento.status !== "pago")))
        .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))
    : [];
  const os = minhas.find((o) => o.id === osId) || null;
  const cli = (o: OS) => d.cli[o.clienteId]?.nome || "Cliente";

  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }) }, [log, passo]);
  useEffect(() => () => rec.current?.abort?.(), []);

  if (!f) return <Sheet title="Assistente"><p className="muted">O assistente é para técnicos com acesso liberado.</p></Sheet>;

  const diz = (...m: Msg[]) => setLog((l) => [...l, ...m]);
  const eu = (txt: string) => ({ de: "eu" as const, txt });
  const bot = (txt: ReactNode) => ({ de: "bot" as const, txt });

  async function grava(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await run(fn);
      diz(bot(<>✅ {ok}</>));
      return true;
    } catch {
      diz(bot("Não consegui salvar. Confira a internet e tente de novo."));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const escolher = (o: OS) => {
    setOsId(o.id);
    diz(eu(`${cli(o)} · ${numOS(o.numero)}`), bot(<>Certo. <b>{cli(o)}</b>, {STATUS[o.status].toLowerCase()}, {o.pagamento.status === "pago" ? "já pago" : "a receber " + brl(o.total)}. O que você quer lançar?</>));
    setPasso({ p: "menu" });
  };

  const trocar = () => { setOsId(null); diz(eu("Outro serviço"), bot("Qual serviço?")); setPasso({ p: "escolher" }) };

  const iniciar = async () => {
    if (!os) return;
    diz(eu("Iniciar serviço"));
    await grava(() => patchOS(os.id, { status: "em_andamento" }), "Serviço iniciado.");
    setPasso({ p: "menu" });
  };

  const concluir = async () => {
    if (!os) return;
    diz(eu("Sim, concluir"));
    const ok = await grava(() => patchOS(os.id, { status: "concluida", concluidaEm: today() }), `${numOS(os.numero)} concluída.`);
    if (ok && os.pagamento.status !== "pago") {
      diz(bot(<>O cliente já pagou os <b>{brl(os.total)}</b>?</>));
      setPasso({ p: "perguntaPg" });
    } else setPasso({ p: "menu" });
  };

  const pagar = async (forma: string) => {
    if (!os) return;
    diz(eu("Confirmar"));
    await grava(() => patchOS(os.id, { pagamento: { forma, status: "pago", pagoEm: today() } }), `Pagamento de ${brl(os.total)} no ${FORMAS[forma]} registrado.`);
    setPasso({ p: "menu" });
  };

  const salvarNota = async () => {
    if (!os || !texto.trim()) return;
    const txt = texto.trim();
    diz(eu(txt));
    const ok = await grava(() => addNota(os.id, txt, f.id), "Anotação salva na OS.");
    if (ok) { setTexto(""); setPasso({ p: "menu" }) }
  };

  const ditar = () => {
    if (ouvindo) { rec.current?.stop?.(); return }
    const r = criarReconhecedor();
    if (!r) { diz(bot("Este navegador não tem ditado. Use o microfone do teclado do celular.")); return }
    rec.current = r;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    r.onresult = (e: any) => {
      const falado = Array.from(e.results as ArrayLike<{ 0: { transcript: string } }>).map((x) => x[0].transcript).join(" ");
      setTexto((v) => (v ? v + " " : "") + falado);
    };
    r.onend = () => setOuvindo(false);
    r.onerror = () => setOuvindo(false);
    setOuvindo(true);
    r.start();
  };

  const B = ({ children, onClick, pri }: { children: ReactNode; onClick: () => void; pri?: boolean }) => (
    <button className={"btn" + (pri ? " pri" : "")} disabled={busy} onClick={onClick}>{children}</button>
  );

  let opcoes: ReactNode = null;
  if (passo.p === "escolher" || !os) {
    opcoes = minhas.length ? (
      minhas.map((o) => (
        <B key={o.id} onClick={() => escolher(o)}>
          {o.hora || "--:--"} · {cli(o)}{o.data !== t ? ` (${fmtDC(o.data)})` : ""}
        </B>
      ))
    ) : (
      <span className="muted small">Nenhum serviço seu em aberto hoje.</span>
    );
  } else if (passo.p === "menu") {
    opcoes = (
      <>
        {os.status === "agendada" && <B onClick={iniciar}>{I.play} Iniciar</B>}
        {(os.status === "agendada" || os.status === "em_andamento") && (
          <B pri onClick={() => { diz(eu("Concluir serviço"), bot(<>Concluir a {numOS(os.numero)} de <b>{cli(os)}</b>?</>)); setPasso({ p: "confConcluir" }) }}>{I.check} Concluir</B>
        )}
        {os.pagamento.status !== "pago" && (
          <B onClick={() => { diz(eu("Registrar pagamento"), bot("Qual foi a forma de pagamento?")); setPasso({ p: "forma" }) }}>{I.coin} Pagamento</B>
        )}
        <B onClick={() => { diz(eu("Anotar"), bot("Escreva ou toque no microfone e fale.")); setPasso({ p: "nota" }) }}>{I.edit} Anotar</B>
        <B onClick={trocar}>{I.left} Outro serviço</B>
      </>
    );
  } else if (passo.p === "confConcluir") {
    opcoes = (<><B pri onClick={concluir}>Sim, concluir</B><B onClick={() => { diz(eu("Voltar")); setPasso({ p: "menu" }) }}>Voltar</B></>);
  } else if (passo.p === "perguntaPg") {
    opcoes = (
      <>
        <B pri onClick={() => { diz(eu("Sim, já pagou"), bot("Qual foi a forma de pagamento?")); setPasso({ p: "forma" }) }}>Sim, já pagou</B>
        <B onClick={() => { diz(eu("Ainda não"), bot("Ok, fica como a receber.")); setPasso({ p: "menu" }) }}>Ainda não</B>
      </>
    );
  } else if (passo.p === "forma") {
    opcoes = (
      <>
        {Object.entries(FORMAS).map(([k, v]) => (
          <B key={k} onClick={() => { diz(eu(v), bot(<>Marcar <b>{brl(os.total)}</b> como pago no <b>{v}</b>?</>)); setPasso({ p: "confPg", forma: k }) }}>{v}</B>
        ))}
        <B onClick={() => { diz(eu("Voltar")); setPasso({ p: "menu" }) }}>Voltar</B>
      </>
    );
  } else if (passo.p === "confPg") {
    const forma = passo.forma;
    opcoes = (<><B pri onClick={() => pagar(forma)}>Confirmar</B><B onClick={() => { diz(eu("Voltar")); setPasso({ p: "menu" }) }}>Voltar</B></>);
  } else if (passo.p === "nota") {
    opcoes = (
      <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%" }}>
        <textarea id="assist-nota" placeholder="Ex.: mancha de vinho no assento do meio, cliente quer impermeabilizar" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <div className="acts">
          <button className={"btn" + (ouvindo ? " danger" : "")} onClick={ditar}>{ouvindo ? "■ Parar" : "🎤 Falar"}</button>
          <B pri onClick={salvarNota}>Salvar anotação</B>
          <B onClick={() => { setTexto(""); diz(eu("Voltar")); setPasso({ p: "menu" }) }}>Voltar</B>
        </div>
      </div>
    );
  }

  return (
    <Sheet title="Assistente">
      <div className="chat">
        <div className="bal bot">Olá, {f.nome.split(" ")[0]}! Em qual serviço você está?</div>
        {log.map((m, i) => <div key={i} className={"bal " + m.de}>{m.txt}</div>)}
        <div className="acts chat-op" ref={fim}>{opcoes}</div>
      </div>
    </Sheet>
  );
}
