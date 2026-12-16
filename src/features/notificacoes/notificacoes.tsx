"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { I } from "@/components/icons";
import { Empty, Sheet } from "@/components/ui";
import { useData } from "@/features/data/data-provider";
import { useUI } from "@/features/ui/ui-provider";
import { FORMAS, addDays, brl, fmtMes, numOS, relDia, today } from "@/lib/format";

// Notificações derivadas dos dados que a pessoa já pode ler (a RLS decide o que chega).
// Nada é gravado no banco: o que já foi visto fica no navegador (localStorage), por conta.

const JANELA = 7; // dias para trás
const MAX_VISTAS = 400;

export type Notif = {
  id: string;
  quando: string; // yyyy-mm-dd ou ISO
  titulo: string;
  texto: string;
  tipo: "acesso" | "pago" | "concluida" | "nota" | "nova" | "comissao";
  abrir: { os: string } | { rota: string };
};

const ICONE: Record<Notif["tipo"], keyof typeof I> = {
  acesso: "team", pago: "cash", concluida: "check", nota: "chat", nova: "cal", comissao: "coin",
};

const chave = (uid: string) => `higflow:notif-vistas:${uid}`;
const dia = (s: string) => String(s || "").slice(0, 10);
const ordem = (s: string) => (s.length <= 10 ? s + "T12:00:00" : s);

function lerVistas(uid: string): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(chave(uid)) || "[]") as string[]) } catch { return new Set() }
}

/** Lista as notificações da conta logada + controle do que já foi visto. */
export function useNotificacoes() {
  const { data, d, role, me } = useData();
  const uid = me?.id || "";
  const [vistas, setVistas] = useState<Set<string>>(() => (uid ? lerVistas(uid) : new Set()));

  useEffect(() => {
    if (!uid) return;
    setVistas(lerVistas(uid));
    const k = (e: StorageEvent) => { if (e.key === chave(uid)) setVistas(lerVistas(uid)) };
    addEventListener("storage", k);
    return () => removeEventListener("storage", k);
  }, [uid]);

  const lista = useMemo<Notif[]>(() => {
    const t = today();
    const desde = addDays(t, -JANELA);
    const out: Notif[] = [];
    const cliNome = (id: string) => d.cli[id]?.nome || "Cliente";

    if (role.r === "admin") {
      // pedidos de acesso ainda não liberados (só o dono/admin lê essa tabela)
      const comAcesso = new Set(data.funcionarios.map((f) => f.userId).filter(Boolean));
      for (const p of data.pedidos) {
        if (comAcesso.has(p.userId)) continue;
        out.push({
          id: "acesso:" + p.userId, quando: p.em || t, tipo: "acesso",
          titulo: "Pedido de acesso", texto: `${p.nome || "Uma pessoa"} quer entrar no sistema.`, abrir: { rota: "/equipe" },
        });
      }
      for (const o of d.os) {
        if (o.status === "cancelada") continue;
        if (o.pagamento.status === "pago" && o.pagamento.pagoEm && dia(o.pagamento.pagoEm) >= desde) {
          const forma = FORMAS[o.pagamento.forma] ? ` (${FORMAS[o.pagamento.forma]})` : "";
          out.push({
            id: `pago:${o.id}:${o.pagamento.pagoEm}`, quando: o.pagamento.pagoEm, tipo: "pago",
            titulo: "Pagamento confirmado", texto: `${numOS(o.numero)} · ${cliNome(o.clienteId)} · ${brl(o.total)}${forma}`, abrir: { os: o.id },
          });
        }
        if (o.status === "concluida" && o.concluidaEm && dia(o.concluidaEm) >= desde) {
          out.push({
            id: `concluida:${o.id}:${o.concluidaEm}`, quando: o.concluidaEm, tipo: "concluida",
            titulo: "Serviço concluído", texto: `${numOS(o.numero)} · ${cliNome(o.clienteId)}${o.pagamento.status === "pago" ? "" : " · falta receber"}`, abrir: { os: o.id },
          });
        }
      }
      const osById = new Map(d.os.map((o) => [o.id, o]));
      for (const n of data.notas) {
        const autor = n.funcionarioId ? d.func[n.funcionarioId] : undefined;
        if (!autor || autor.papel === "admin" || dia(n.em) < desde) continue;
        const o = osById.get(n.osId);
        out.push({
          id: "nota:" + n.id, quando: n.em, tipo: "nota",
          titulo: `Anotação de ${autor.nome}`, texto: `${o ? numOS(o.numero) + " · " : ""}${n.texto}`, abrir: { os: n.osId },
        });
      }
    } else if (role.r === "func") {
      const fid = role.f.id;
      const minhas = d.os.filter((o) => o.funcionarioIds.includes(fid));
      for (const o of minhas) {
        if (o.status === "cancelada" || o.data < t || dia(o.criadoEm) < desde) continue;
        out.push({
          id: "nova:" + o.id, quando: o.criadoEm, tipo: "nova",
          titulo: "Nova OS na sua agenda", texto: `${relDia(o.data)}${o.hora ? " " + o.hora : ""} · ${cliNome(o.clienteId)}`, abrir: { os: o.id },
        });
      }
      const minhasIds = new Set(minhas.map((o) => o.id));
      for (const n of data.notas) {
        if (!minhasIds.has(n.osId) || n.funcionarioId === fid || dia(n.em) < desde) continue;
        const o = minhas.find((x) => x.id === n.osId);
        out.push({
          id: "nota:" + n.id, quando: n.em, tipo: "nota",
          titulo: "Recado na OS", texto: `${o ? numOS(o.numero) + " · " : ""}${n.texto}`, abrir: { os: n.osId },
        });
      }
      for (const c of data.comissoes) {
        if (c.funcionarioId !== fid || !c.pagoEm || dia(c.pagoEm) < desde) continue;
        out.push({
          id: `comissao:${c.mes}:${c.pagoEm}`, quando: c.pagoEm, tipo: "comissao",
          titulo: "Comissão paga", texto: `${fmtMes(c.mes)} · ${brl(c.valor)}`, abrir: { rota: "/comissoes" },
        });
      }
    }
    return out.sort((a, b) => ordem(b.quando).localeCompare(ordem(a.quando)));
  }, [data, d, role]);

  const novas = lista.filter((n) => !vistas.has(n.id)).length;

  const gravar = useCallback((fn: (s: Set<string>) => void) => {
    if (!uid) return;
    const atual = lerVistas(uid);
    fn(atual);
    // guarda só o que ainda está na lista (mais o resto até o limite)
    const ativos = new Set(lista.map((n) => n.id));
    const ids = [...atual].sort((x, y) => Number(ativos.has(y)) - Number(ativos.has(x))).slice(0, MAX_VISTAS);
    try { localStorage.setItem(chave(uid), JSON.stringify(ids)) } catch {}
    setVistas(new Set(ids));
  }, [uid, lista]);

  const setLida = useCallback((id: string, lida: boolean) => gravar((s) => { if (lida) s.add(id); else s.delete(id) }), [gravar]);
  const marcarTodas = useCallback((lida: boolean) => gravar((s) => { for (const n of lista) { if (lida) s.add(n.id); else s.delete(n.id) } }), [gravar, lista]);

  return { lista, vistas, novas, setLida, marcarTodas };
}

/** Botão do sininho com o número de novidades. */
export function Sininho({ className, rotulo }: { className?: string; rotulo?: boolean }) {
  const { novas } = useNotificacoes();
  const { openM } = useUI();
  const aria = novas ? `Notificações (${novas} novas)` : "Notificações";
  return (
    <button type="button" className={className} onClick={() => openM("notif")} aria-label={aria} title={aria}>
      <span className="bell-ic">{I.bell}{novas > 0 && <span className="bell-n">{novas > 99 ? "99+" : novas}</span>}</span>
      {rotulo && " Notificações"}
    </button>
  );
}

const quandoTxt = (s: string) => {
  const r = relDia(dia(s));
  return s.length > 10 ? `${r} ${new Date(s).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : r;
};

/** Painel (sheet) com a lista. Abrir não marca nada: a pessoa marca como lida/não lida (ou toca na notificação). */
export function NotificacoesSheet() {
  const { lista, vistas, novas, setLida, marcarTodas } = useNotificacoes();
  const { openM, closeM } = useUI();
  const router = useRouter();
  const [aba, setAba] = useState<"nao" | "todas">(() => (novas ? "nao" : "todas"));
  const mostrar = aba === "nao" ? lista.filter((n) => !vistas.has(n.id)) : lista;

  const abrir = (n: Notif) => {
    setLida(n.id, true);
    if ("os" in n.abrir) openM("osView", { id: n.abrir.os });
    else { closeM(); router.push(n.abrir.rota) }
  };

  return (
    <Sheet title="Notificações">
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <div className="chips" role="group" aria-label="Filtro">
          <button type="button" className="chip" aria-pressed={aba === "nao"} onClick={() => setAba("nao")}>Não lidas{novas ? ` (${novas})` : ""}</button>
          <button type="button" className="chip" aria-pressed={aba === "todas"} onClick={() => setAba("todas")}>Todas</button>
        </div>
        <span style={{ flex: 1 }} />
        {novas > 0
          ? <button type="button" className="btn sm" onClick={() => marcarTodas(true)}>{I.check} Marcar todas como lidas</button>
          : lista.length > 0 && <button type="button" className="btn sm" onClick={() => marcarTodas(false)}>Marcar todas como não lidas</button>}
      </div>
      {!mostrar.length ? (
        aba === "nao" && lista.length
          ? <Empty title="Tudo lido" text="Nenhuma notificação não lida. Veja as antigas em Todas." />
          : <Empty title="Nada novo por aqui" text={`Pedidos de acesso, pagamentos e serviços dos últimos ${JANELA} dias aparecem aqui.`} />
      ) : (
        <div className="card list">
          {mostrar.map((n) => {
            const nova = !vistas.has(n.id);
            return (
              <div key={n.id} className={"row notif" + (nova ? " nova" : "")}>
                <button type="button" className="notif-main" onClick={() => abrir(n)}>
                  <span className={"notif-ic t-" + n.tipo}>{I[ICONE[n.tipo]]}</span>
                  <div className="main">
                    <div className="t">{n.titulo}{nova && <span className="notif-dot" aria-label="não lida" />}</div>
                    <div className="s">{n.texto}</div>
                    <div className="muted small">{quandoTxt(n.quando)}</div>
                  </div>
                </button>
                <button
                  type="button" className="icon-btn notif-tg"
                  onClick={() => setLida(n.id, nova)}
                  aria-label={nova ? "Marcar como lida" : "Marcar como não lida"} title={nova ? "Marcar como lida" : "Marcar como não lida"}
                >
                  {nova ? I.check : <span className="notif-dot vazio" />}
                </button>
              </div>
            );
          })}
        </div>
      )}
      <div className="muted small" style={{ marginTop: 10 }}>Mostra os últimos {JANELA} dias. Pedidos de acesso ficam até serem liberados. Toque em ✓ para marcar como lida, ou no círculo para voltar a não lida.</div>
    </Sheet>
  );
}
