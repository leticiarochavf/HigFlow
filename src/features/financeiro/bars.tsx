"use client";

import { Fragment, useState } from "react";
import { MES, MESL, brl, fmtMes } from "@/lib/format";

export type SerieMes = { k: string; fa: number; sa: number };

/** Faturado x saídas dos últimos meses (colunas lado a lado). Passar o mouse (ou tocar) mostra os valores do mês. */
export function Bars({ serie, atual }: { serie: SerieMes[]; atual: string }) {
  const [hov, setHov] = useState<number | null>(null);
  const W = 600, H = 220, pl = 56, pb = 26, pt = 10;
  const max = Math.max(1, ...serie.flatMap((s) => [s.fa, s.sa]));
  const nice = ((v: number) => {
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const m = v / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  })(max);
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / nice);
  const gw = (W - pl) / serie.length;
  const bw = Math.min(28, gw / 3.2);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * nice);
  const k = (v: number) => (v >= 1000 ? (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : String(Math.round(v)));
  const h = hov != null ? serie[hov] : null;
  const hx = hov != null ? pl + gw * hov + gw / 2 : 0;
  const hy = h ? Math.min(y(h.fa), y(h.sa)) : 0;

  return (
    <div className="chart" style={{ position: "relative" }} onMouseLeave={() => setHov(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Faturado e saídas por mês">
        {ticks.map((t, i) => (
          <Fragment key={i}>
            <line x1={pl} x2={W} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" />
            <text x={pl - 8} y={y(t) + 4} textAnchor="end">{k(t)}</text>
          </Fragment>
        ))}
        {serie.map((s, i) => {
          const cx = pl + gw * i + gw / 2;
          return (
            <g key={s.k}>
              {hov === i && <rect x={pl + gw * i + 2} y={pt} width={gw - 4} height={H - pt - pb} rx="6" fill="var(--surface-2)" />}
              <rect x={cx - bw - 2} y={y(s.fa)} width={bw} height={Math.max(0, H - pb - y(s.fa))} rx="4" fill="var(--green)" opacity={s.k === atual || hov === i ? 1 : 0.7} />
              <rect x={cx + 2} y={y(s.sa)} width={bw} height={Math.max(0, H - pb - y(s.sa))} rx="4" fill="var(--sky-ink)" opacity={s.k === atual || hov === i ? 0.6 : 0.4} />
              <text x={cx} y={H - 8} textAnchor="middle" style={s.k === atual || hov === i ? { fontWeight: 700, fill: "var(--fg)" } : undefined}>{MES[+s.k.slice(5) - 1]}</text>
              <rect
                x={pl + gw * i} y={0} width={gw} height={H} fill="transparent" style={{ cursor: "pointer" }}
                onMouseEnter={() => setHov(i)} onClick={() => setHov(hov === i ? null : i)}
                aria-label={`${fmtMes(s.k)}: faturado ${brl(s.fa)}, saídas ${brl(s.sa)}`}
              />
            </g>
          );
        })}
      </svg>
      {h && (
        <div className="tip" style={{ left: `clamp(80px, ${(hx / W) * 100}%, calc(100% - 80px))`, top: `${(Math.max(hy, pt + 40) / H) * 100}%` }}>
          <b style={{ textTransform: "capitalize" }}>{MESL[+h.k.slice(5) - 1]} {h.k.slice(0, 4)}</b>
          <div><i style={{ background: "var(--green)" }} />Faturado<span>{brl(h.fa)}</span></div>
          <div><i style={{ background: "var(--sky-ink)", opacity: 0.55 }} />Saídas<span>{brl(h.sa)}</span></div>
          <div style={{ borderTop: "1px solid var(--line)", marginTop: 4, paddingTop: 4 }}>Saldo<span style={{ color: h.fa - h.sa < 0 ? "var(--danger)" : undefined }}>{brl(h.fa - h.sa)}</span></div>
        </div>
      )}
    </div>
  );
}
