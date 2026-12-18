"use client";

import { Fragment, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Empty } from "@/components/ui";
import { I } from "@/components/icons";
import { useData } from "@/features/data/data-provider";
import { patchOS } from "@/features/data/actions";
import { useUI } from "@/features/ui/ui-provider";
import {
  DIA, addDays, corDe, corOS, durOS, firstName, fmtData, fmtHm, hm, pad, parseYmd, relDia, rotasDia, today,
} from "@/lib/format";
import type { OS } from "@/types/domain";
import { OSRow } from "./os-row";

const semanaDe = (day: string) => {
  const wd = (parseYmd(day).getDay() + 6) % 7;
  return [...Array(7)].map((_, i) => addDays(day, i - wd));
};

/* ---------- arrastar agendamento (só admin) ---------- */
const SEGURAR_MS = 2000; // tempo segurando para entrar no modo arrastar
const MOSTRA_MS = 250; // só mostra a barra de "segurando" depois disso (toque curto não pisca)
const TOLERA_PX = 10; // mexeu mais que isso antes do tempo = rolagem, cancela
const PASSO = 15; // encaixe em minutos
const TROCA_DIA_MS = 600; // parado sobre um dia da semana por esse tempo = abre esse dia
type Hold = { o: OS; x: number; y: number; timer: number; offM: number; dur: number };
type Drag = { o: OS; dur: number; offM: number; m: number; sobre: string | null };
type Mover = { o: OS; dia: string; m: number; dur: number };
const vibra = (ms: number) => { try { navigator.vibrate?.(ms) } catch { /* sem suporte */ } };

type Bloco = { o: OS; start: number; end: number; col: number; cols: number };

/** Distribui as OS que se sobrepõem em colunas lado a lado. */
function layoutDia(lista: OS[]): Bloco[] {
  const itens = lista
    .filter((o) => hm(o.hora) != null)
    .map((o) => ({ o, start: hm(o.hora)!, end: hm(o.hora)! + durOS(o), col: 0, cols: 1 }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Bloco[] = [];
  let grupo: Bloco[] = [];
  let fim = -1;
  const fecha = () => {
    const cols: number[] = [];
    for (const it of grupo) {
      let c = cols.findIndex((e) => e <= it.start);
      if (c < 0) { c = cols.length; cols.push(0) }
      cols[c] = it.end;
      it.col = c;
    }
    grupo.forEach((it) => (it.cols = cols.length));
    out.push(...grupo);
    grupo = [];
  };
  for (const it of itens) {
    if (grupo.length && it.start >= fim) { fecha(); fim = -1 }
    grupo.push(it);
    fim = Math.max(fim, it.end);
  }
  if (grupo.length) fecha();
  return out;
}

export function DayAgenda({ list, day, setDay, showEquipe }: { list: OS[]; day: string; setDay: (d: string) => void; showEquipe?: boolean }) {
  const { d, role } = useData();
  const { openM, run } = useUI();
  // admin move qualquer OS; técnico só as OS em que está escalado (RLS + gatilho os_func_guard)
  const meuId = role.r === "func" ? role.f.id : null;
  const podeMover = role.r === "admin" || !!meuId;
  const podeMoverOS = (o: OS) => role.r === "admin" || (!!meuId && o.funcionarioIds.includes(meuId));
  const t = today();
  const PX = 60;
  const semana = semanaDe(day);
  const doDia = list.filter((o) => o.data === day && o.status !== "cancelada");
  const blocks = layoutDia(doDia);
  const semHora = doDia.filter((o) => hm(o.hora) == null);
  let h0 = 7, h1 = 19;
  blocks.forEach((b) => { h0 = Math.min(h0, Math.floor(b.start / 60)); h1 = Math.max(h1, Math.ceil(b.end / 60)) });
  h1 = Math.min(h1, 24);
  const y = (m: number) => ((m - h0 * 60) / 60) * PX;
  const H = (h1 - h0) * PX;
  const agora = new Date();
  const nowM = agora.getHours() * 60 + agora.getMinutes();
  const rota = rotasDia(
    doDia.filter((o) => o.status !== "concluida").sort((a, b) => a.hora.localeCompare(b.hora)).map((o) => d.cli[o.clienteId]).filter(Boolean),
  );
  const rd = relDia(day);

  /* ----- arrastar ----- */
  const colRef = useRef<HTMLDivElement>(null);
  const hold = useRef<Hold | null>(null);
  const [holding, setHolding] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [mover, setMover] = useState<Mover | null>(null);
  const [salvando, setSalvando] = useState(false);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const engole = useRef(false); // engole o clique que vem depois de um arraste
  const ptr = useRef({ x: 0, y: 0 });
  const sobreT = useRef<{ k: string; t: number } | null>(null);
  const geo = useRef({ h0, h1, day });
  geo.current = { h0, h1, day };

  const minDe = (clientY: number, dg: { dur: number; offM: number }) => {
    const el = colRef.current;
    if (!el) return null;
    const { h0: a, h1: b } = geo.current;
    const raw = a * 60 + ((clientY - el.getBoundingClientRect().top) / PX) * 60 - dg.offM;
    const snap = Math.round(raw / PASSO) * PASSO;
    return Math.max(a * 60, Math.min(Math.max(a * 60, b * 60 - dg.dur), snap));
  };

  // bloqueia a rolagem do celular só enquanto está arrastando
  useEffect(() => {
    const tm = (e: TouchEvent) => { if (dragRef.current) e.preventDefault() };
    window.addEventListener("touchmove", tm, { passive: false });
    return () => window.removeEventListener("touchmove", tm);
  }, []);

  // rolagem automática perto da borda da tela + troca de dia/semana parado sobre ela
  useEffect(() => {
    if (!drag) return;
    let raf = 0;
    const tick = () => {
      const { y: py } = ptr.current;
      const borda = 70;
      const dy = py < borda ? -Math.ceil((borda - py) / 6) : py > innerHeight - borda ? Math.ceil((py - innerHeight + borda) / 6) : 0;
      if (dy) {
        window.scrollBy(0, dy);
        setDrag((g) => {
          if (!g || g.sobre) return g;
          const m = minDe(py, g);
          return m == null || m === g.m ? g : { ...g, m };
        });
      }
      const st = sobreT.current;
      if (st && Date.now() - st.t >= TROCA_DIA_MS) {
        sobreT.current = st.k.startsWith("sem:") ? { k: st.k, t: Date.now() } : null;
        const { day: cur } = geo.current;
        const alvo = st.k.startsWith("sem:") ? addDays(cur, Number(st.k.slice(4)) * 7) : st.k;
        if (alvo !== cur) { vibra(15); setDay(alvo) }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!drag]);

  const fimHold = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
    setHolding(null);
  };

  const onMove = (e: PointerEvent) => {
    ptr.current = { x: e.clientX, y: e.clientY };
    const g = dragRef.current;
    if (!g) {
      const h = hold.current;
      if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > TOLERA_PX) solta(); // é rolagem, não arraste
      return;
    }
    e.preventDefault();
    const alvo = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-drop]");
    const k = alvo?.dataset.drop ?? null;
    if (k) {
      if (sobreT.current?.k !== k) sobreT.current = { k, t: Date.now() };
    } else sobreT.current = null;
    const sobre = k && !k.startsWith("sem:") ? k : null;
    const m = minDe(e.clientY, g) ?? g.m;
    if (m !== g.m || sobre !== g.sobre) {
      if (m !== g.m && !sobre) vibra(5);
      setDrag({ ...g, m: sobre ? g.m : m, sobre });
    }
  };

  const solta = (e?: PointerEvent) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", solta);
    window.removeEventListener("pointercancel", cancela);
    document.body.classList.remove("ag-arrastando");
    fimHold();
    sobreT.current = null;
    const g = dragRef.current;
    if (!g) return;
    setDrag(null);
    setTimeout(() => (engole.current = false), 400);
    if (!e) return;
    const dia = g.sobre ?? geo.current.day;
    const iniM = hm(g.o.hora)!;
    if (dia === g.o.data && g.m === iniM) return; // soltou no mesmo lugar
    setMover({ o: g.o, dia, m: g.m, dur: g.dur });
  };
  const cancela = () => solta();

  const onDown = (e: RPointerEvent<HTMLButtonElement>, o: OS, start: number) => {
    if (!podeMoverOS(o) || mover || (e.pointerType === "mouse" && e.button !== 0)) return;
    fimHold();
    const el = colRef.current;
    const dur = durOS(o);
    const offM = el ? Math.max(0, h0 * 60 + ((e.clientY - el.getBoundingClientRect().top) / PX) * 60 - start) : 0;
    ptr.current = { x: e.clientX, y: e.clientY };
    const id = o.id;
    const mostra = window.setTimeout(() => hold.current?.o.id === id && setHolding(id), MOSTRA_MS);
    const timer = window.setTimeout(() => {
      clearTimeout(mostra);
      if (hold.current?.o.id !== id) return;
      hold.current = null;
      setHolding(null);
      engole.current = true;
      vibra(40);
      document.body.classList.add("ag-arrastando");
      window.getSelection()?.removeAllRanges();
      setDrag({ o, dur, offM, m: start, sobre: null });
    }, SEGURAR_MS);
    hold.current = { o, x: e.clientX, y: e.clientY, timer, offM, dur };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", solta);
    window.addEventListener("pointercancel", cancela);
  };

  useEffect(() => () => { fimHold(); document.body.classList.remove("ag-arrastando") }, []);

  const confirmaMover = async () => {
    if (!mover) return;
    setSalvando(true);
    try {
      await run(() => patchOS(mover.o.id, { data: mover.dia, hora: fmtHm(mover.m) }), "Agendamento movido");
      setDay(mover.dia);
      setMover(null);
    } catch { /* aviso já mostrado */ } finally { setSalvando(false) }
  };

  // bloco fantasma: onde a OS vai cair (durante o arraste ou esperando a confirmação)
  const fant = drag && !drag.sobre ? { o: drag.o, m: drag.m, dur: drag.dur } : mover && mover.dia === day ? { o: mover.o, m: mover.m, dur: mover.dur } : null;
  const movendoId = drag?.o.id ?? mover?.o.id ?? null;
  // mantém o bloco arrastado montado ao trocar de dia (o toque continua preso a ele)
  const arrastado = drag && !blocks.some((b) => b.o.id === drag.o.id) ? [{ o: drag.o, start: hm(drag.o.hora) ?? 0, end: 0, col: 0, cols: 1, fora: true }] : [];

  return (
    <div className="sec">
      <div className="ag-week">
        <button className="icon-btn" data-drop={drag ? "sem:-1" : undefined} aria-label="Semana anterior" onClick={() => setDay(addDays(day, -7))}>{I.left}</button>
        {semana.map((k) => {
          const dt = parseYmd(k);
          const n = list.filter((o) => o.data === k && o.status !== "cancelada");
          return (
            <button key={k} data-drop={drag ? k : undefined} className={"ag-day" + (k === t ? " today" : "") + (drag?.sobre === k ? " drop" : "")} aria-pressed={k === day} aria-label={`${fmtData(k)}, ${n.length} serviços`} onClick={() => setDay(k)}>
              <span>{DIA[dt.getDay()]}</span>
              <b>{dt.getDate()}</b>
              <i>{n.slice(0, 4).map((o, j) => <em key={j} style={{ background: k === day ? "#fff" : corDe(corOS(o, d.serv)).bd }} />)}</i>
            </button>
          );
        })}
        <button className="icon-btn" data-drop={drag ? "sem:1" : undefined} aria-label="Próxima semana" onClick={() => setDay(addDays(day, 7))}>{I.right}</button>
      </div>

      <div className="sec-h">
        <h2>
          {rd}{["Hoje", "Amanhã", "Ontem"].includes(rd) ? ", " + fmtData(day) : ""}{" "}
          <span className="muted small" style={{ fontWeight: 500, fontFamily: "var(--font-body)" }}>· {doDia.length} {doDia.length === 1 ? "serviço" : "serviços"}</span>
        </h2>
        <div className="acts">
          {day !== t && <button className="btn sm" onClick={() => setDay(t)}>Hoje</button>}
          {rota.links.map((u, i) => <a key={u} className="btn sm pri" href={u} target="_blank" rel="noopener noreferrer">{I.pin} Rota do dia no Maps{rota.links.length > 1 ? ` (parte ${i + 1}/${rota.links.length})` : ""}</a>)}
          {rota.semEndereco > 0 && <span className="hint">{rota.semEndereco} cliente(s) sem endereço ficaram fora da rota.</span>}
        </div>
      </div>

      {semHora.length > 0 && (
        <div className="card list">
          <div className="day-h">Sem horário definido</div>
          {semHora.map((o) => <OSRow key={o.id} o={o} showDate={false} />)}
        </div>
      )}

      {podeMover && (blocks.length > 0 || !!drag || !!mover) && (
        <p className="hint ag-dica">Dica: segure um agendamento por 2 segundos para arrastar para outro horário ou dia.</p>
      )}
      {drag && <p className="ag-aviso">{drag.sobre ? `Soltar em ${fmtData(drag.sobre)} às ${fmtHm(drag.m)}` : `Arraste para o horário. Pare sobre um dia da semana para trocar de dia.`}</p>}

      {doDia.length === 0 && !drag && !fant ? (
        <div className="card"><Empty title="Dia livre" text="Nenhum serviço agendado neste dia." /></div>
      ) : (
        (blocks.length > 0 || !!drag || !!fant) && (
          <div className="card" style={{ padding: "14px 10px 14px 0" }}>
            <div className="ag-grid" style={{ height: H }}>
              <div className="ag-hours">
                {[...Array(h1 - h0 + 1)].map((_, i) => <div key={i} style={{ top: i * PX }}>{pad(h0 + i)}:00</div>)}
              </div>
              <div className="ag-col" ref={colRef}>
                {[...Array(h1 - h0)].map((_, i) => (
                  <Fragment key={i}>
                    <div className="hl" style={{ top: i * PX }} />
                    <div className="hl half" style={{ top: i * PX + PX / 2 }} />
                  </Fragment>
                ))}
                {day === t && nowM >= h0 * 60 && nowM <= h1 * 60 && <div className="ag-now" style={{ top: y(nowM) }} />}
                {[...blocks, ...arrastado].map((b) => {
                  const fora = "fora" in b;
                  const o = b.o, c = d.cli[o.clienteId], k = corDe(corOS(o, d.serv));
                  const top = y(b.start) + 1, hgt = Math.max(y(b.end) - y(b.start) - 3, 40), w = 100 / b.cols;
                  const eq = o.funcionarioIds.map((i) => firstName(d.func[i]?.nome)).filter(Boolean).join(", ");
                  return (
                    <button
                      key={o.id}
                      className={"ag-blk" + (o.status === "concluida" ? " done" : "") + (hgt < 50 ? " short" : "") + (holding === o.id ? " holding" : "") + (movendoId === o.id ? " lifted" : "") + (podeMoverOS(o) ? " movel" : "")}
                      title={`${fmtHm(b.start)}–${fmtHm(b.end)} · ${c?.nome || "Cliente removido"}`}
                      style={{ ...(fora ? { visibility: "hidden" as const } : {}), top, height: hgt, left: `calc(${b.col * w}% + 6px)`, width: `calc(${w}% - 8px)`, background: k.bg, borderColor: k.bd, color: k.fg }}
                      onClick={() => { if (engole.current) { engole.current = false; return } openM("osView", { id: o.id }) }}
                      onPointerDown={(e) => onDown(e, o, b.start)}
                      onContextMenu={podeMoverOS(o) ? (e) => e.preventDefault() : undefined}
                    >
                      <span className="h">
                        {fmtHm(b.start)}–{fmtHm(b.end)}{o.status === "em_andamento" ? " · em andamento" : o.status === "concluida" ? (o.pagamento.status !== "pago" ? " · aguardando pagamento" : " · concluída") : ""}
                      </span>
                      <span className="c">{c?.nome || "Cliente removido"}</span>
                      {hgt >= 58 && <span className="x">{o.itens.map((i) => i.nome).join(", ")}</span>}
                      {hgt >= 76 && <span className="x">{[c?.bairro, showEquipe ? eq : ""].filter(Boolean).join(" · ")}</span>}
                    </button>
                  );
                })}
                {fant && (() => {
                  const c = d.cli[fant.o.clienteId], k = corDe(corOS(fant.o, d.serv));
                  const hgt = Math.max(y(fant.m + fant.dur) - y(fant.m) - 3, 40);
                  return (
                    <div className={"ag-blk ghost" + (hgt < 50 ? " short" : "")} aria-hidden style={{ top: y(fant.m) + 1, height: hgt, left: 6, width: "calc(100% - 8px)", background: k.bg, borderColor: k.bd, color: k.fg }}>
                      <span className="h">{fmtHm(fant.m)}–{fmtHm(fant.m + fant.dur)}</span>
                      <span className="c">{c?.nome || "Cliente removido"}</span>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        )
      )}

      {mover && (
        <div className="ov" onClick={(e) => { if (e.target === e.currentTarget && !salvando) setMover(null) }}>
          <div className="sheet ag-conf" role="dialog" aria-modal="true" aria-label="Mover agendamento">
            <div className="sh-b">
              <b className="ag-conf-t">Mover para {DIA[parseYmd(mover.dia).getDay()]} {fmtHm(mover.m)}?</b>
              <span className="muted">
                {d.cli[mover.o.clienteId]?.nome || "Cliente removido"}: de {fmtData(mover.o.data)} {mover.o.hora} para {fmtData(mover.dia)} às {fmtHm(mover.m)}.
              </span>
            </div>
            <div className="sh-f">
              <button className="btn" disabled={salvando} onClick={() => setMover(null)}>Cancelar</button>
              <button className="btn pri" disabled={salvando} onClick={confirmaMover}>{salvando ? "Movendo…" : "Mover"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
