"use client";

import { useState } from "react";
import { I } from "@/components/icons";
import { Mark, Wordmark } from "@/components/brand";
import { Pill, WaBtn } from "@/components/ui";
import { patchOS } from "@/features/data/actions";
import { useData } from "@/features/data/data-provider";
import { DayAgenda } from "@/features/os/day-agenda";
import { OSRow } from "@/features/os/os-row";
import { useUI } from "@/features/ui/ui-provider";
import { EMPRESA, atrasada, brl, endTxt, firstName, rotaLink, semRotaMsg, today } from "@/lib/format";

/** Visão do técnico: só as OS em que ele está escalado. */
export function MinhaAgenda() {
  const { d, role } = useData();
  const { openM, run } = useUI();
  const [day, setDay] = useState(today());
  if (role.r !== "func") return null;
  const f = role.f;
  const t = today();

  const mine = d.os.filter((o) => o.funcionarioIds.includes(f.id) && o.status !== "cancelada");
  const hoje = mine.filter((o) => o.data === t);
  const atras = mine.filter((o) => o.data < t && o.status !== "concluida");
  const prox = hoje.filter((o) => o.status !== "concluida").sort((a, b) => a.hora.localeCompare(b.hora))[0];
  const pc = prox && d.cli[prox.clienteId];
  const concluidas = hoje.filter((o) => o.status === "concluida").length;

  return (
    <>
      <div className="topbar">
        <div>
          <div className="mob-brand"><Mark w={46} sw={7} /><Wordmark h={20} /></div>
          <h1>Olá, {firstName(f.nome)}</h1>
          <div className="sub">
            {hoje.length ? `${hoje.length} serviço${hoje.length > 1 ? "s" : ""} hoje · ${concluidas} concluído${concluidas === 1 ? "" : "s"}` : "Nenhum serviço hoje"}
          </div>
        </div>
        <button className="btn pri" onClick={() => openM("assistente")}>{I.chat} Assistente</button>
      </div>

      {prox && (
        <section className="card agora" aria-label="Serviço de agora">
          <span className="lbl">{prox.status === "em_andamento" ? "Em andamento agora" : "Próximo serviço"}</span>
          <div className="top">
            <span className="hr">{prox.hora ? prox.hora.slice(0, 5) : "--:--"}</span>
            <Pill st={prox.status} late={atrasada(prox)} pg={prox.pagamento} />
          </div>
          <div>
            <h2 style={{ fontSize: "1.2rem" }}>{pc?.nome || "Cliente"}</h2>
            <div className="small muted">{endTxt(pc) || "Endereço não cadastrado"}</div>
            {semRotaMsg(pc) && <div className="note" role="alert" style={{ marginTop: 6 }}>{semRotaMsg(pc)}</div>}
          </div>
          <div className="info">
            {prox.itens.map((i) => `${i.qtd}× ${i.nome}`).join(" · ") || "Sem serviços"}
            {prox.pagamento.status !== "pago" && <> · Cobrar <b>{brl(prox.total)}</b></>}
          </div>
          <div className="acts2">
            {rotaLink(pc) && <a className="btn" href={rotaLink(pc)!} target="_blank" rel="noopener noreferrer">{I.pin} Rota</a>}
            {pc?.telefone && <a className="btn" href={"tel:" + pc.telefone.replace(/[^\d+]/g, "")}>{I.phone} Ligar</a>}
            <WaBtn
              tel={pc?.telefone}
              msg={`Olá ${firstName(pc?.nome)}! Aqui é o ${firstName(f.nome)}, da ${EMPRESA}. Estou a caminho para a ${prox.itens.map((i) => i.nome.toLowerCase()).join(", ")}.`}
              label="Estou a caminho"
            />
            <button className="btn" onClick={() => openM("osView", { id: prox.id })}>Abrir OS</button>
          </div>
          {prox.status === "agendada" ? (
            <button className="btn pri lg" onClick={() => run(() => patchOS(prox.id, { status: "em_andamento" }), "Serviço iniciado.")}>{I.play} Iniciar serviço</button>
          ) : (
            <button className="btn pri lg" onClick={() => openM("assistente")}>{I.check} Concluir e registrar pagamento</button>
          )}
        </section>
      )}

      {atras.length > 0 && (
        <section className="sec">
          <h2>Pendentes de dias anteriores</h2>
          <div className="card list">{atras.map((o) => <OSRow key={o.id} o={o} />)}</div>
        </section>
      )}

      <DayAgenda list={mine} day={day} setDay={setDay} />
    </>
  );
}
