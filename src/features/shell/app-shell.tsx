"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { BrandStack, Mark, Wordmark } from "@/components/brand";
import { I } from "@/components/icons";
import { Sheet, Toasts } from "@/components/ui";
import { Pending } from "@/features/auth/pending";
import { useData } from "@/features/data/data-provider";
import { Sininho } from "@/features/notificacoes/notificacoes";
import { ModalHost } from "@/features/ui/modal-host";
import { useUI } from "@/features/ui/ui-provider";
import { EMPRESA } from "@/lib/format";
import { getTheme, setTheme, type ThemePref } from "@/lib/theme";

type NavItem = [href: string, label: string, icon: ReactElement];

/** Menu lateral do admin, enxuto: dia a dia e gestão, separados por uma linha. Equipe e Serviços ficam em Configurações. */
const GRUPOS_ADMIN: NavItem[][] = [
  [["/painel", "Painel", I.home], ["/os", "Agenda", I.cal], ["/os?ver=lista", "OS", I.os], ["/clientes", "Clientes", I.users], ["/recorrencia", "Recorrência", I.repeat]],
  [["/financeiro", "Financeiro", I.cash], ["/indicadores", "Indicadores", I.chart], ["/relatorios", "Relatórios", I.doc]],
];
const CADASTROS: NavItem[] = [["/equipe", "Equipe", I.team], ["/servicos", "Serviços", I.tag]];
const NAV_ADMIN: NavItem[] = [...GRUPOS_ADMIN.flat(), ...CADASTROS];
const NAV_FUNC: NavItem[] = [["/agenda", "Minha agenda", I.cal], ["/comissoes", "Comissões", I.coin]];
const FUNC_PATHS = NAV_FUNC.map((n) => n[0]);
// celular (admin): Painel, OS, [+ Nova OS], Clientes, Mais
const MOB_ADMIN: NavItem[] = [["/painel", "Painel", I.home], ["/os", "OS", I.os], ["__nova", "Nova OS", I.plus], ["/clientes", "Clientes", I.users], ["__mais", "Mais", I.more]];
const MOB_FUNC: NavItem[] = [["/agenda", "Agenda", I.cal], ["__assist", "Assistente", I.chat], ["/comissoes", "Comissões", I.coin]];
const MAIS_ITENS = NAV_ADMIN.filter((n) => !n[0].startsWith("/os") && !MOB_ADMIN.some((m) => m[0] === n[0]));
const MAIS_PATHS = MAIS_ITENS.map((n) => n[0]);

const Msg = ({ t, children }: { t: string; children: ReactNode }) => (
  <div className="center">
    <div className="card">
      <BrandStack />
      {t !== "HigFlow" && <h1>{t}</h1>}
      {children}
    </div>
  </div>
);

export function VerComo({ id = "ver-como" }: { id?: string }) {
  const { data, verComo } = useData();
  const router = useRouter();
  const { closeM } = useUI();
  const fs = data.funcionarios.filter((f) => f.ativo);
  if (!fs.length) return null;
  return (
    <div style={{ marginTop: 8 }}>
      <label className="fl" style={{ fontSize: ".78rem" }}>
        Ver como técnico
        <select id={id} value="" onChange={(e) => { if (e.target.value) { verComo(e.target.value); closeM(); router.push("/agenda") } }}>
          <option value="">Escolha…</option>
          {fs.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
      </label>
    </div>
  );
}

const TEMAS: [ThemePref, string][] = [["light", "Claro"], ["dark", "Escuro"], ["auto", "Automático"]];

export function ConfigSheet() {
  const { role, me, signOut } = useData();
  const { closeM } = useUI();
  const router = useRouter();
  const [tema, setTema] = useState<ThemePref>(getTheme);
  const nome = ("f" in role ? role.f?.nome : "") || me?.name || (me?.isOwner ? "Proprietário" : "Administrador");
  return (
    <Sheet title="Configurações">
      <div className="lbl">Conta</div>
      <div className="card" style={{ padding: 12, marginTop: 6 }}>
        <b>{nome}</b>
        {me?.email && <div className="muted small">{me.email}</div>}
        <div className="muted small">{role.r === "admin" ? (me?.isOwner ? "Proprietário · Administrador" : "Administrador") : "Funcionário"}</div>
      </div>

      <div className="lbl" style={{ marginTop: 18 }}>Tema</div>
      <div className="chips" role="group" aria-label="Tema" style={{ marginTop: 6 }}>
        {TEMAS.map(([v, l]) => (
          <button key={v} type="button" className="chip" aria-pressed={tema === v} onClick={() => { setTheme(v); setTema(v) }}>{l}</button>
        ))}
      </div>
      {tema === "auto" && <div className="muted small" style={{ marginTop: 6 }}>Segue o tema claro/escuro do aparelho.</div>}

      {role.r === "admin" && <div style={{ marginTop: 10 }}><VerComo id="ver-como-cfg" /></div>}

      {role.r === "admin" && (
        <>
          <div className="lbl" style={{ marginTop: 18 }}>Cadastros</div>
          <div className="card list" style={{ marginTop: 6 }}>
            {CADASTROS.map(([href, label, icn]) => (
              <button key={href} className="row" onClick={() => { closeM(); router.push(href) }}>
                <span style={{ width: 22, color: "var(--green)" }}>{icn}</span>
                <div className="main"><div className="t">{label}</div></div>
                {I.right}
              </button>
            ))}
          </div>
        </>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 18 }}>
        <button className="btn sm" style={{ width: "100%" }} onClick={signOut}>Trocar de conta</button>
        <button className="btn sm danger" style={{ width: "100%" }} onClick={signOut}>Sair</button>
      </div>
    </Sheet>
  );
}

export function MaisSheet() {
  const { closeM, openM } = useUI();
  const router = useRouter();
  return (
    <Sheet title="Mais">
      <div className="card list">
        <button className="row" onClick={() => openM("config")}>
          <span style={{ width: 22, color: "var(--green)" }}>{I.gear}</span>
          <div className="main"><div className="t">Configurações</div></div>
          {I.right}
        </button>
      </div>
      <div className="card list" style={{ marginTop: 12 }}>
        {MAIS_ITENS.map(([href, label, icn]) => (
          <button key={href} className="row" onClick={() => { closeM(); router.push(href) }}>
            <span style={{ width: 22, color: "var(--green)" }}>{icn}</span>
            <div className="main"><div className="t">{label}</div></div>
            {I.right}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { status, slow, role, me, verComo } = useData();
  const pathname = usePathname();
  const ver = useSearchParams().get("ver");
  const atual = pathname + (ver ? "?ver=" + ver : "");
  const router = useRouter();
  const { openM } = useUI();

  const fora =
    (role.r === "func" && !FUNC_PATHS.includes(pathname)) || (role.r === "admin" && FUNC_PATHS.includes(pathname));
  useEffect(() => {
    if (status !== "ready" || !fora) return;
    router.replace(role.r === "func" ? "/agenda" : "/painel");
  }, [status, fora, role.r, router]);

  if (status === "loading") {
    return (
      <Msg t="HigFlow">
        <p className="muted" style={{ margin: 0 }}>
          {slow ? "Os dados estão demorando para chegar. Confira a internet; a tela atualiza sozinha." : "Carregando agenda, clientes e financeiro…"}
        </p>
      </Msg>
    );
  }
  if (status === "error") {
    return (
      <Msg t="Sem acesso aos dados">
        <p className="muted" style={{ margin: 0 }}>Não foi possível ler os dados. Confira a conexão e tente de novo, ou peça acesso ao administrador.</p>
        <button className="btn" onClick={() => window.location.reload()}>Tentar de novo</button>
      </Msg>
    );
  }
  if (role.r === "none") {
    return <Msg t="Conta não identificada"><p className="muted" style={{ margin: 0 }}>Entre com sua conta para usar o sistema.</p></Msg>;
  }
  if (role.r === "pending") return <><Pending /><Toasts /></>;
  if (fora) return null;

  const grupos: NavItem[][] = role.r === "admin" ? GRUPOS_ADMIN : [NAV_FUNC];
  const mob = role.r === "admin" ? MOB_ADMIN : MOB_FUNC;
  const toque = (href: string) =>
    href === "__mais" ? openM("mais") : href === "__nova" ? openM("osForm") : href === "__assist" ? openM("assistente") : router.push(href);
  const preview = role.r === "func" && role.preview;

  return (
    <>
      {preview && role.r === "func" && (
        <div className="banner" style={{ borderRadius: 0, justifyContent: "center", paddingBlock: 8, position: "sticky", top: "env(safe-area-inset-top,0px)", zIndex: 30 }}>
          <span>Você está vendo o app como <b style={{ display: "inline" }}>{role.f.nome}</b> (técnico).</span>
          <button className="btn sm pri" onClick={() => { verComo(null); router.push("/painel") }}>Voltar ao admin</button>
        </div>
      )}
      <div className="app">
        <aside className="side">
          <div className="brand">
            <Mark w={54} sw={7} />
            <div>
              <Wordmark h={22} />
              <small style={{ marginTop: 3 }}>{EMPRESA}</small>
            </div>
            <Sininho className="icon-btn bell-side" />
          </div>
          {grupos.map((itens, gi) => (
            <div key={gi} className={"nav-g" + (gi ? " sep" : "")}>
              {itens.map(([href, label, icn]) => (
                <Link key={href} href={href} className="nav-a" aria-current={atual === href ? "page" : undefined}>{icn} {label}</Link>
              ))}
            </div>
          ))}
          {slow && <div className="muted small" style={{ marginTop: "auto", padding: "0 8px 6px" }}>Dados podem estar desatualizados.</div>}
          <button type="button" className="who cfg-btn" style={slow ? { marginTop: 0 } : undefined} onClick={() => openM("config")} aria-label="Configurações">
            {I.gear}
            <span className="main">
              <b>{role.f?.nome || (me?.isOwner ? "Proprietário" : "Administrador")}</b>
            </span>
          </button>
        </aside>
        <main>
          <Sininho className="bell-mob" />
          <div className="wrap">{children}</div>
        </main>
        <nav className="bnav" aria-label="Navegação">
          {mob.map(([href, label, icn]) =>
            href === "__nova" ? (
              <span key={href} className="fab-w"><button className="fab" aria-label={label} onClick={() => toque(href)}>{icn}</button></span>
            ) : (
              <button
                key={href}
                aria-current={pathname === href || (href === "__mais" && MAIS_PATHS.includes(pathname)) ? "page" : undefined}
                onClick={() => toque(href)}
              >
                {icn}<span>{label}</span>
              </button>
            ),
          )}
        </nav>
      </div>
      <ModalHost />
      <Toasts />
    </>
  );
}
