"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { I } from "@/components/icons";
import { useData } from "@/features/data/data-provider";
import { useUI } from "@/features/ui/ui-provider";
import { pad } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";
import type { OS } from "@/types/domain";

const BUCKET = "os-anexos";
const MAX_MB = 10;
const DOCS = ".pdf,.doc,.docx,.xls,.xlsx,.txt";

type Anexo = {
  id: string; caminho: string; nome: string; tipo: string; tamanho: number;
  legenda: string; em: string; funcionarioId: string | null; userId: string | null; url?: string;
};

const fmtEm = (iso: string) => {
  const x = new Date(iso);
  return isNaN(x.getTime()) ? "" : `${pad(x.getDate())}/${pad(x.getMonth() + 1)} ${pad(x.getHours())}:${pad(x.getMinutes())}`;
};
const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const ehImg = (tipo: string) => tipo.startsWith("image/");

/** Reduz a foto para no máx. 1600 px e JPEG 80% (rede fraca no celular). Se o navegador não abrir o formato, envia o original. */
async function comprimir(f: File): Promise<File> {
  if (!ehImg(f.type) || f.type === "image/gif") return f;
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement("canvas");
    cv.width = Math.round(bmp.width * k);
    cv.height = Math.round(bmp.height * k);
    cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/jpeg", 0.8));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return f;
  }
}

/** Comprime (se for foto), envia ao Storage e registra em os_anexos. Lança erro se falhar. */
export async function subirAnexo(osId: string, original: File, legenda: string, funcionarioId: string | null) {
  const sb = getSupabase();
  const f = await comprimir(original);
  if (f.size > MAX_MB * 1048576) throw new Error("grande:" + original.name);
  const ext = (f.name.match(/\.([a-z0-9]{1,5})$/i)?.[1] || "bin").toLowerCase();
  const caminho = `${osId}/${crypto.randomUUID()}.${ext}`;
  const up = await sb.storage.from(BUCKET).upload(caminho, f, { contentType: f.type || undefined });
  if (up.error) throw up.error;
  const { error } = await sb.from("os_anexos").insert({
    os_id: osId, caminho, nome: original.name, tipo: f.type, tamanho: f.size,
    legenda: legenda.trim(), funcionario_id: funcionarioId,
  });
  if (error) { await sb.storage.from(BUCKET).remove([caminho]); throw error }
}

export type AnexoPendente = { id: string; file: File; legenda: string };

/** Anexos escolhidos numa OS nova: ficam na tela e sobem logo depois que a OS é salva. */
export function AnexosPendentes({ lista, set }: { lista: AnexoPendente[]; set: (l: AnexoPendente[]) => void }) {
  const camRef = useRef<HTMLInputElement>(null);
  const arqRef = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    const m: Record<string, string> = {};
    lista.forEach((p) => { if (ehImg(p.file.type)) m[p.id] = URL.createObjectURL(p.file) });
    setUrls(m);
    return () => Object.values(m).forEach((u) => URL.revokeObjectURL(u));
  }, [lista]);
  function add(files: FileList | null) {
    if (files?.length) set([...lista, ...Array.from(files).map((file) => ({ id: crypto.randomUUID(), file, legenda: "" }))]);
    if (camRef.current) camRef.current.value = "";
    if (arqRef.current) arqRef.current.value = "";
  }
  return (
    <div className="anx">
      <span className="lbl">Fotos e documentos ({lista.length})</span>
      {lista.map((p) => (
        <div key={p.id} className="anx-pend">
          {urls[p.id] ? <img src={urls[p.id]} alt="" /> : <span className="anx-doc">{I.os}</span>}
          <div>
            <small>{p.file.name} · {kb(p.file.size)}</small>
            <input placeholder="Legenda (opcional)" value={p.legenda} onChange={(e) => set(lista.map((x) => (x.id === p.id ? { ...x, legenda: e.target.value } : x)))} />
          </div>
          <button type="button" className="btn sm ghost" aria-label="Remover" onClick={() => set(lista.filter((x) => x.id !== p.id))}>{I.trash}</button>
        </div>
      ))}
      <div className="acts">
        <button type="button" className="btn sm" onClick={() => camRef.current?.click()}>📷 Tirar foto</button>
        <button type="button" className="btn sm" onClick={() => arqRef.current?.click()}>📎 Galeria ou documento</button>
      </div>
      {lista.length > 0 && <span className="hint">Os anexos são enviados quando você salvar a OS.</span>}
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => add(e.target.files)} />
      <input ref={arqRef} type="file" accept={`image/*,${DOCS}`} multiple hidden onChange={(e) => add(e.target.files)} />
    </div>
  );
}

export function Anexos({ os }: { os: OS }) {
  const { d, role } = useData();
  const { run, toast } = useUI();
  const sb = getSupabase();
  const isAdmin = role.r === "admin";
  const meuFunc = role.r === "admin" || role.r === "func" ? role.f?.id ?? null : null;
  const [lista, setLista] = useState<Anexo[]>([]);
  const [meuUid, setMeuUid] = useState<string | null>(null);
  const [legenda, setLegenda] = useState("");
  const [busy, setBusy] = useState(false);
  const [ver, setVer] = useState<Anexo | null>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const arqRef = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    const { data, error } = await sb.from("os_anexos").select("*").eq("os_id", os.id).order("em");
    if (error) return;
    const rows: Anexo[] = (data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id), caminho: String(r.caminho), nome: String(r.nome || ""), tipo: String(r.tipo || ""),
      tamanho: Number(r.tamanho) || 0, legenda: String(r.legenda || ""), em: String(r.em),
      funcionarioId: (r.funcionario_id as string) || null, userId: (r.user_id as string) || null,
    }));
    if (rows.length) {
      const { data: urls } = await sb.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.caminho), 3600);
      const m = new Map((urls || []).map((u: { path: string | null; signedUrl: string }) => [u.path, u.signedUrl]));
      rows.forEach((r) => (r.url = m.get(r.caminho) as string | undefined));
    }
    setLista(rows);
  }, [sb, os.id]);

  useEffect(() => { carregar() }, [carregar]);
  useEffect(() => { sb.auth.getUser().then(({ data }: { data: { user: { id: string } | null } }) => setMeuUid(data.user?.id ?? null)) }, [sb]);

  async function enviar(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    let ok = 0;
    for (const original of Array.from(files)) {
      if (original.size > MAX_MB * 4 * 1048576) { toast(`${original.name}: arquivo grande demais`, "err"); continue }
      try {
        await run(() => subirAnexo(os.id, original, legenda, meuFunc));
        ok++;
      } catch (e) { if (e instanceof Error && e.message.startsWith("grande:")) toast(`${original.name}: maior que ${MAX_MB} MB`, "err") }
    }
    if (ok) { toast(ok > 1 ? `${ok} anexos salvos` : "Anexo salvo"); setLegenda("") }
    if (camRef.current) camRef.current.value = "";
    if (arqRef.current) arqRef.current.value = "";
    await carregar();
    setBusy(false);
  }

  async function apagar(a: Anexo) {
    if (!confirm("Excluir este anexo?")) return;
    try {
      await run(async () => {
        const { error } = await sb.from("os_anexos").delete().eq("id", a.id);
        if (error) throw error;
        await sb.storage.from(BUCKET).remove([a.caminho]);
      }, "Anexo excluído");
      setVer(null);
      await carregar();
    } catch {}
  }

  const podeApagar = (a: Anexo) => isAdmin || (!!meuUid && a.userId === meuUid);
  const autor = (a: Anexo) => (a.funcionarioId ? d.func[a.funcionarioId]?.nome || "Funcionário" : "Escritório");

  return (
    <div className="anx">
      <span className="lbl">Fotos e documentos ({lista.length})</span>
      {lista.length > 0 && (
        <div className="anx-grid">
          {lista.map((a) => (
            <button key={a.id} type="button" className="anx-it" onClick={() => setVer(a)}>
              {ehImg(a.tipo) && a.url ? <img src={a.url} alt={a.legenda || a.nome} loading="lazy" /> : <span className="anx-doc">{I.os}<small>{a.nome.split(".").pop()?.toUpperCase()}</small></span>}
              <span className="anx-cap">{a.legenda || a.nome}</span>
              <span className="anx-m">{fmtEm(a.em)} · {autor(a)}</span>
            </button>
          ))}
        </div>
      )}
      <input id="anx-leg" placeholder="Legenda (opcional). Ex.: rasgo no braço esquerdo antes do serviço" value={legenda} onChange={(e) => setLegenda(e.target.value)} />
      <div className="acts">
        <button type="button" className="btn sm" disabled={busy} onClick={() => camRef.current?.click()}>📷 Tirar foto</button>
        <button type="button" className="btn sm" disabled={busy} onClick={() => arqRef.current?.click()}>📎 Galeria ou documento</button>
        {busy && <span className="hint">Enviando…</span>}
      </div>
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => enviar(e.target.files)} />
      <input ref={arqRef} type="file" accept={`image/*,${DOCS}`} multiple hidden onChange={(e) => enviar(e.target.files)} />

      {ver && (
        <div className="anx-ver" onClick={() => setVer(null)}>
          <div onClick={(e) => e.stopPropagation()}>
            {ehImg(ver.tipo) ? <img src={ver.url} alt={ver.legenda || ver.nome} /> : <p><b>{ver.nome}</b></p>}
            <p>{ver.legenda && <b>{ver.legenda} · </b>}{fmtEm(ver.em)} · {autor(ver)} · {kb(ver.tamanho)}</p>
            <div className="acts">
              <a className="btn sm" href={ver.url} target="_blank" rel="noopener noreferrer" download={ver.nome}>Abrir original</a>
              {podeApagar(ver) && <button type="button" className="btn sm" onClick={() => apagar(ver)}>{I.trash} Excluir</button>}
              <button type="button" className="btn sm pri" onClick={() => setVer(null)}>Fechar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
