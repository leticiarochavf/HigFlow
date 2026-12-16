// Gerador de PDF mínimo (sem dependências): texto em Helvetica, retângulos, linhas e uma imagem JPEG.
// Coordenadas em pontos, com y contado de cima para baixo. Página A4 (595 x 842).

export const A4 = { w: 595, h: 842 };
type RGB = [number, number, number];

// Larguras (1/1000 em) dos caracteres WinAnsi 32..255 — Helvetica e Helvetica-Bold (AFM padrão).
const W_REG = "278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,556,222,556,333,1000,556,556,333,1000,667,333,1000,556,611,556,556,222,222,333,333,350,556,1000,333,1000,500,333,944,556,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500".split(",").map(Number);
const W_BOLD = "278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,611,278,556,500,1000,556,556,333,1000,667,333,1000,611,611,611,611,278,278,500,500,350,556,1000,333,1000,556,333,944,611,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556".split(",").map(Number);

// Caracteres Unicode fora de Latin-1 que existem no WinAnsi (cp1252).
const CP1252: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99,
  "−": 0x2d, " ": 0x20, " ": 0x20,
};

/** Converte texto para códigos WinAnsi (caractere sem equivalente vira "?"). */
function codes(s: string): number[] {
  const out: number[] = [];
  for (const ch of String(s ?? "")) {
    const u = ch.codePointAt(0)!;
    if (CP1252[ch] !== undefined) out.push(CP1252[ch]);
    else if ((u >= 32 && u < 127) || (u >= 0xa1 && u <= 0xff)) out.push(u);
    else if (u === 9 || u === 10 || u === 13) out.push(32);
    else out.push(63);
  }
  return out;
}

const lit = (cs: number[]) =>
  "(" + cs.map((c) => (c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : c < 127 ? String.fromCharCode(c) : "\\" + c.toString(8).padStart(3, "0"))).join("") + ")";

const n = (v: number) => (Math.round(v * 100) / 100).toString();
const col = (c: RGB) => c.map((v) => n(v / 255)).join(" ");

export type TextOpts = { size?: number; bold?: boolean; color?: RGB; align?: "left" | "right" | "center" };

export class Pdf {
  private pages: string[][] = [];
  private img: { data: Uint8Array; w: number; h: number } | null = null;

  constructor() {
    this.addPage();
  }

  get page() {
    return this.pages.length;
  }

  addPage() {
    this.pages.push([]);
  }

  private op(s: string) {
    this.pages[this.pages.length - 1].push(s);
  }

  width(s: string, size = 10, bold = false) {
    const t = bold ? W_BOLD : W_REG;
    return (codes(s).reduce((a, c) => a + (t[c - 32] ?? 556), 0) * size) / 1000;
  }

  /** Quebra o texto em linhas que cabem em maxW. */
  wrap(s: string, maxW: number, size = 10, bold = false): string[] {
    const out: string[] = [];
    for (const par of String(s ?? "").split(/\r?\n/)) {
      let linha = "";
      for (const palavra of par.split(/\s+/).filter(Boolean)) {
        const tenta = linha ? linha + " " + palavra : palavra;
        if (this.width(tenta, size, bold) <= maxW || !linha) linha = tenta;
        else {
          out.push(linha);
          linha = palavra;
        }
      }
      out.push(linha);
    }
    return out;
  }

  text(x: number, y: number, s: string, o: TextOpts = {}) {
    const size = o.size ?? 10;
    const w = this.width(s, size, o.bold);
    const px = o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
    this.op(`BT ${col(o.color ?? [17, 17, 17])} rg /${o.bold ? "F2" : "F1"} ${n(size)} Tf ${n(px)} ${n(A4.h - y)} Td ${lit(codes(s))} Tj ET`);
  }

  rect(x: number, y: number, w: number, h: number, fill: RGB) {
    this.op(`${col(fill)} rg ${n(x)} ${n(A4.h - y - h)} ${n(w)} ${n(h)} re f`);
  }

  line(x1: number, y1: number, x2: number, y2: number, color: RGB = [200, 200, 200], width = 0.7) {
    this.op(`${col(color)} RG ${n(width)} w ${n(x1)} ${n(A4.h - y1)} m ${n(x2)} ${n(A4.h - y2)} l S`);
  }

  /** Desenha a imagem JPEG (uma por documento). */
  image(jpeg: Uint8Array, imgW: number, imgH: number, x: number, y: number, w: number, h: number) {
    this.img = { data: jpeg, w: imgW, h: imgH };
    this.op(`q ${n(w)} 0 0 ${n(h)} ${n(x)} ${n(A4.h - y - h)} cm /Im1 Do Q`);
  }

  build(): Blob {
    const enc = new TextEncoder();
    const parts: Uint8Array[] = [];
    const offsets: number[] = [];
    let len = 0;
    const push = (b: Uint8Array | string) => {
      const u = typeof b === "string" ? enc.encode(b) : b;
      parts.push(u);
      len += u.length;
    };
    const obj = (id: number, body: string | Uint8Array[]) => {
      offsets[id] = len;
      push(`${id} 0 obj\n`);
      if (typeof body === "string") push(body);
      else body.forEach(push);
      push("\nendobj\n");
    };

    const np = this.pages.length;
    // 1 catálogo, 2 páginas, 3-4 fontes, 5 imagem, depois (página, conteúdo) para cada página
    const pageId = (i: number) => 6 + i * 2;
    push("%PDF-1.4\n%âãÏÓ\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, `<< /Type /Pages /Count ${np} /Kids [${this.pages.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] >>`);
    obj(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    obj(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    if (this.img) {
      obj(5, [
        enc.encode(`<< /Type /XObject /Subtype /Image /Width ${this.img.w} /Height ${this.img.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${this.img.data.length} >>\nstream\n`),
        this.img.data,
        enc.encode("\nendstream"),
      ]);
    } else obj(5, "null");
    this.pages.forEach((ops, i) => {
      const content = ops.join("\n");
      obj(pageId(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${this.img ? " /XObject << /Im1 5 0 R >>" : ""} >> /Contents ${pageId(i) + 1} 0 R >>`);
      obj(pageId(i) + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    });
    const total = 6 + np * 2;
    const xref = len;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let i = 1; i < total; i++) x += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
    push(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts as BlobPart[], { type: "application/pdf" });
  }
}
