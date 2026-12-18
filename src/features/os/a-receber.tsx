"use client";

import { useData } from "@/features/data/data-provider";
import { OSGrouped } from "@/features/os/os-row";
import { brl } from "@/lib/format";
import type { OS } from "@/types/domain";

/** Quanto falta receber da OS: total menos o que o cliente já pagou antecipado. */
export const saldoOS = (o: OS) => Math.max(0, (o.total || 0) - (o.pagamento.antecipado || 0));

/** OS marcadas (não canceladas) e ainda não pagas, por data/hora. */
export function useAReceber() {
  const { d } = useData();
  const list: OS[] = d.os
    .filter((o) => o.status !== "cancelada" && o.pagamento.status !== "pago")
    .sort((a, b) => a.data.localeCompare(b.data) || (a.hora || "").localeCompare(b.hora || ""));
  const soma = (l: OS[]) => l.reduce((a, o) => a + saldoOS(o), 0);
  return { list, total: soma(list), feito: soma(list.filter((o) => o.status === "concluida")) };
}

export function AReceberSection({ title = "A receber" }: { title?: string }) {
  const { list, total, feito } = useAReceber();
  const nAg = list.filter((o) => o.status === "concluida").length;
  return (
    <section className="sec">
      <div className="sec-h">
        <h2>{title} · {list.length} OS</h2>
        <span className="num" style={{ fontWeight: 700 }}>Total {brl(total)}</span>
      </div>
      {nAg > 0 && (
        <div className="acts">
          <span className="pill st-aguardando">Aguardando pagamento</span>
          <span className="small num" style={{ alignSelf: "center", fontWeight: 600 }}>{nAg} OS · {brl(feito)}</span>
        </div>
      )}
      <OSGrouped list={list} emptyTitle="Nada a receber" emptyText="Todas as OS marcadas já estão pagas." />
    </section>
  );
}
