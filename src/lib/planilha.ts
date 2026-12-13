// Leitura de planilhas no navegador, sem bibliotecas: CSV (; , ou tab) e Excel .xlsx.
// O .xlsx é um zip de XMLs: lemos o zip à mão e descompactamos com DecompressionStream.

export type Tabela = string[][];

export async function lerPlanilha(file: File): Promise<Tabela> {
  const nome = file.name.toLowerCase();
  const buf = new Uint8Array(await file.arrayBuffer());
  if (nome.endsWith(".xlsx") || (buf[0] === 0x50 && buf[1] === 0x4b)) return lerXlsx(buf);
  if (nome.endsWith(".xls")) throw new Error("Arquivo .xls antigo: abra no Excel e salve como .xlsx ou CSV.");
  return lerCsv(decodificar(buf));
}

/** UTF-8; se vier com caracteres quebrados, tenta Windows-1252 (CSV salvo pelo Excel antigo). */
function decodificar(buf: Uint8Array): string {
  const u = new TextDecoder("utf-8").decode(buf);
  return u.includes("�") ? new TextDecoder("windows-1252").decode(buf) : u;
}

export function lerCsv(txt: string): Tabela {
  txt = txt.replace(/^﻿/, "");
  const l1 = txt.slice(0, txt.search(/\r?\n|$/));
  const conta = (c: string) => l1.split(c).length;
  const sep = [";", "\t", ","].reduce((a, b) => (conta(b) > conta(a) ? b : a));
  const linhas: Tabela = [];
  let lin: string[] = [], cel = "", aspas = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (aspas) {
      if (ch === '"') {
        if (txt[i + 1] === '"') { cel += '"'; i++ } else aspas = false;
      } else cel += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { lin.push(cel); cel = "" }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && txt[i + 1] === "\n") i++;
      lin.push(cel); linhas.push(lin); lin = []; cel = "";
    } else cel += ch;
  }
  if (cel || lin.length) { lin.push(cel); linhas.push(lin) }
  return limpar(linhas);
}

const limpar = (t: Tabela) => t.map((l) => l.map((c) => String(c ?? "").trim())).filter((l) => l.some(Boolean));

/* ---------- xlsx ---------- */

async function unzip(buf: Uint8Array): Promise<Map<string, () => Promise<string>>> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error("Arquivo .xlsx inválido.");
  const total = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out = new Map<string, () => Promise<string>>();
  for (let n = 0; n < total; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const metodo = dv.getUint16(p + 10, true);
    const tam = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const loc = dv.getUint32(p + 42, true);
    const nome = dec.decode(buf.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + el + cl;
    out.set(nome, async () => {
      const ini = loc + 30 + dv.getUint16(loc + 26, true) + dv.getUint16(loc + 28, true);
      const dados = buf.slice(ini, ini + tam);
      if (metodo === 0) return dec.decode(dados);
      if (metodo !== 8) throw new Error("Compressão não suportada no .xlsx.");
      const s = new Blob([dados]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Response(s).text();
    });
  }
  return out;
}

const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const tags = (d: Document | Element, t: string) => Array.from(d.getElementsByTagNameNS("*", t));

/** Índice da coluna a partir da referência da célula (A1 → 0, AB7 → 27). */
const colDe = (ref: string) => {
  let n = 0;
  for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

async function lerXlsx(buf: Uint8Array): Promise<Tabela> {
  const z = await unzip(buf);
  const ler = async (n: string) => (z.has(n) ? z.get(n)!() : "");

  const compart = tags(xml(await ler("xl/sharedStrings.xml")), "si").map((si) =>
    tags(si, "t").filter((t) => (t.parentNode as Element)?.localName !== "rPh").map((t) => t.textContent || "").join(""),
  );

  // primeira aba, na ordem do arquivo
  let aba = "xl/worksheets/sheet1.xml";
  const wb = xml(await ler("xl/workbook.xml"));
  const rid = tags(wb, "sheet")[0]?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  if (rid) {
    const rel = tags(xml(await ler("xl/_rels/workbook.xml.rels")), "Relationship").find((r) => r.getAttribute("Id") === rid);
    const alvo = rel?.getAttribute("Target");
    if (alvo) aba = alvo.startsWith("/") ? alvo.slice(1) : "xl/" + alvo.replace(/^\.\//, "");
  }
  if (!z.has(aba)) throw new Error("Não achei a planilha dentro do .xlsx.");

  const linhas: Tabela = [];
  for (const row of tags(xml(await ler(aba)), "row")) {
    const lin: string[] = [];
    tags(row, "c").forEach((c, i) => {
      const ref = c.getAttribute("r");
      const col = ref ? colDe(ref) : i;
      const t = c.getAttribute("t");
      const v = tags(c, "v")[0]?.textContent ?? "";
      let val = v;
      if (t === "s") val = compart[Number(v)] ?? "";
      else if (t === "inlineStr") val = tags(c, "t").map((x) => x.textContent || "").join("");
      else if (t === "b") val = v === "1" ? "Sim" : "Não";
      else if (!t || t === "n") val = /e/i.test(v) && Number.isFinite(Number(v)) ? String(Math.round(Number(v))) : v;
      lin[col] = val;
    });
    linhas.push(Array.from(lin, (x) => x ?? ""));
  }
  return limpar(linhas);
}
