"use client";

import { useData } from "@/features/data/data-provider";
import { DIA, addDays, norm, parseYmd, today } from "@/lib/format";
import { kmEntre, pontoDe } from "@/lib/geo";
import type { Cliente } from "@/types/domain";

type Local = Pick<Cliente, "bairro" | "cidade"> & Partial<Pick<Cliente, "lat" | "lng">>;
type Dia = { data: string; n: number; km: number | null; bairro: boolean; longe: string[] };

const DIAS = 21; // horizonte de busca
const PERTO_KM = 8; // até aqui conta como "perto" para sugerir
const LONGE_KM = 15; // acima disso, alerta de possível atraso

const km = (v: number) => (v < 1 ? "<1 km" : `${v.toFixed(v < 10 ? 1 : 0).replace(".", ",")} km`);

/**
 * Sugere datas em que já há serviço perto do cliente (distância em linha reta pelas coordenadas;
 * sem coordenadas, usa o bairro) e alerta quando o dia escolhido tem serviço longe.
 */
export function RotaSugestao({ local, data: escolhida, set, osId }: { local: Local | null; data: string; set: (d: string) => void; osId?: string }) {
  const { data } = useData();
  const eu = pontoDe(local);
  const b = norm(local?.bairro).trim();
  if (!eu && !b) return null;

  const cli = new Map(data.clientes.map((x) => [x.id, x]));
  const analisa = (dia: string): Dia => {
    const r: Dia = { data: dia, n: 0, km: null, bairro: false, longe: [] };
    for (const o of data.os) {
      if (o.data !== dia || o.status === "cancelada" || o.id === osId) continue;
      const k = cli.get(o.clienteId);
      if (!k) continue;
      r.n++;
      const p = pontoDe(k);
      if (eu && p) {
        const d = kmEntre(eu, p);
        if (r.km === null || d < r.km) r.km = d;
        if (d > LONGE_KM) r.longe.push(`${k.bairro || k.nome} (${km(d)})`);
      } else if (b && norm(k.bairro).trim() === b) r.bairro = true;
      else if (k.bairro && norm(k.cidade) !== norm(local?.cidade)) r.longe.push(`${k.bairro} (outra cidade)`);
    }
    return r;
  };
  const perto = (d: Dia) => (d.km !== null && d.km <= PERTO_KM) || d.bairro;
  const dist = (d: Dia) => (d.km ?? (d.bairro ? 2 : 99));

  const dias = Array.from({ length: DIAS }, (_, i) => addDays(today(), i + 1)).filter((d) => parseYmd(d).getDay() !== 0);
  const melhores = dias.map(analisa).filter(perto).sort((x, y) => dist(x) - dist(y) || x.data.localeCompare(y.data)).slice(0, 3);
  const atual = escolhida ? analisa(escolhida) : null;
  const alerta = atual && !perto(atual) && atual.longe.length > 0 ? atual.longe : null;
  const fmt = (d: string) => `${DIA[parseYmd(d).getDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;

  return (
    <div className="fset">
      <span className="lbl">Sugestão por proximidade{local?.bairro ? ` (${local.bairro})` : ""}</span>
      {melhores.length ? (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {melhores.map((d) => (
            <button key={d.data} type="button" className={"btn sm" + (d.data === escolhida ? " pri" : "")} onClick={() => set(d.data)}>
              {fmt(d.data)} · {d.km !== null ? km(d.km) : "mesmo bairro"}
            </button>
          ))}
        </div>
      ) : (
        <span className="hint">Nenhum serviço a até {PERTO_KM} km nos próximos {DIAS} dias.</span>
      )}
      {!eu && <span className="hint">Cliente sem localização: comparando só pelo bairro.</span>}
      {alerta && <span className="hint">Atenção: neste dia já há serviço longe, em {alerta.join(", ")}. Pode gerar atraso.</span>}
    </div>
  );
}
