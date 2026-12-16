import { EMPRESA, FORMAS, UNID, brl, endTxt, fmtData, fmtDC, numOS, today } from "@/lib/format";
import { A4, Pdf } from "@/lib/pdf";
import type { Cliente, OS } from "@/types/domain";

const subtotal = (it: OS["itens"][number]) => (Number(it.qtd) || 0) * (Number(it.preco) || 0);
const qtdTxt = (it: OS["itens"][number]) => `${it.qtd}${UNID[it.unidade] && it.unidade !== "un" ? " " + UNID[it.unidade] : ""}`;

/* ---------- valor por extenso (reais e centavos) ---------- */
const UN = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CT = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

function ate999(n: number): string {
  if (n === 100) return "cem";
  const c = Math.floor(n / 100), r = n % 100;
  const dz = r < 20 ? UN[r] : DZ[Math.floor(r / 10)] + (r % 10 ? " e " + UN[r % 10] : "");
  return [CT[c], dz].filter(Boolean).join(" e ");
}

function inteiro(n: number): string {
  if (n === 0) return "zero";
  const partes: string[] = [];
  const grupos: [number, string, string][] = [[1e9, "bilhão", "bilhões"], [1e6, "milhão", "milhões"], [1e3, "mil", "mil"]];
  let resto = n;
  for (const [v, s, p] of grupos) {
    const q = Math.floor(resto / v);
    if (q) partes.push(v === 1e3 && q === 1 ? "mil" : `${ate999(q)} ${q === 1 ? s : p}`);
    resto %= v;
  }
  if (resto) partes.push(ate999(resto));
  // "e" antes do último grupo quando ele é < 100 ou centena redonda (ex.: mil e duzentos)
  if (partes.length > 1 && (resto < 100 || resto % 100 === 0) && resto) {
    const ult = partes.pop()!;
    return partes.join(" ") + " e " + ult;
  }
  return partes.join(" ");
}

export function porExtenso(valor: number): string {
  const cent = Math.round((Number(valor) || 0) * 100);
  const r = Math.floor(cent / 100), c = cent % 100;
  const reais = r ? `${inteiro(r)}${r % 1e6 === 0 && r >= 1e6 ? " de" : ""} ${r === 1 ? "real" : "reais"}` : "";
  const cents = c ? `${ate999(c)} ${c === 1 ? "centavo" : "centavos"}` : "";
  return [reais, cents].filter(Boolean).join(" e ") || "zero reais";
}

/** Texto da OS para mandar ao cliente pelo WhatsApp. */
export function textoOS(o: OS, c: Cliente | undefined): string {
  const pago = o.pagamento.status === "pago";
  const ant = o.pagamento.antecipado || 0;
  const falta = Math.max(0, o.total - ant);
  const linhas = [
    `*${EMPRESA} · ${numOS(o.numero)}*`,
    c?.nome ? `Cliente: ${c.nome}` : null,
    `Data: ${fmtData(o.data)}${o.hora ? " às " + o.hora : ""}`,
    "",
    ...o.itens.map((it) => `• ${it.nome} (${qtdTxt(it)}): ${brl(subtotal(it))}`),
    o.desconto > 0 ? `Desconto: − ${brl(o.desconto)}` : null,
    `*Total: ${brl(o.total)}*`,
    !pago && ant > 0 ? `Já pago antecipado: ${brl(ant)}` : null,
    !pago && ant > 0 ? `*Falta pagar: ${brl(falta)}*` : null,
    "",
    pago
      ? `Pagamento recebido em ${fmtDC(o.pagamento.pagoEm)}${FORMAS[o.pagamento.forma] ? " (" + FORMAS[o.pagamento.forma] + ")" : ""}. Obrigado!`
      : `Pagamento: pendente${FORMAS[o.pagamento.forma] ? " (" + FORMAS[o.pagamento.forma] + ")" : ""}.`,
  ];
  return linhas.filter((l) => l !== null).join("\n");
}

/* ---------- PDF ---------- */
const LOGO = { src: "/recibo-logo.jpg", w: 405, h: 200 };
const FAIXA: [number, number, number] = [0, 91, 129]; // azul do site da LavCri, mesma cor do fundo do logo
const BRANCO: [number, number, number] = [255, 255, 255];
const CINZA: [number, number, number] = [102, 102, 102];

let logoBytes: Promise<Uint8Array | null> | null = null;
/** Baixa o logo uma vez só (chamar cedo deixa o compartilhamento mais rápido). */
export function carregarLogo() {
  logoBytes ??= fetch(LOGO.src)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
    .then((b) => new Uint8Array(b))
    .catch(() => ((logoBytes = null), null));
  return logoBytes;
}

export const nomeArquivo = (o: OS, c: Cliente | undefined) =>
  `${o.pagamento.status === "pago" ? "Recibo" : "OS"} ${numOS(o.numero).replace("OS ", "")} - ${(c?.nome || "cliente").replace(/[\\/:*?"<>|]+/g, "")}.pdf`;

/** PDF do recibo (se pago) ou da ordem de serviço, com o logo no topo: só cliente, serviços e valores. */
export async function pdfOS(o: OS, c: Cliente | undefined): Promise<Blob> {
  const pago = o.pagamento.status === "pago";
  const forma = FORMAS[o.pagamento.forma] || "";
  const doc = new Pdf();
  const M = 40, R = A4.w - M, LARG = R - M;
  let y = 0;
  const cabe = (h: number) => {
    if (y + h > A4.h - 40) {
      doc.addPage();
      y = 40;
    }
  };

  // Faixa do topo com o logo
  doc.rect(0, 0, A4.w, 118, FAIXA);
  const logo = await carregarLogo();
  if (logo) doc.image(logo, LOGO.w, LOGO.h, M, 20, 78 * (LOGO.w / LOGO.h), 78);
  else doc.text(M, 68, EMPRESA, { size: 26, bold: true, color: BRANCO });
  doc.text(R, 54, pago ? "RECIBO" : "ORDEM DE SERVIÇO", { size: 18, bold: true, color: BRANCO, align: "right" });
  doc.text(R, 74, numOS(o.numero), { size: 12, color: BRANCO, align: "right" });
  doc.text(R, 92, `Emitido em ${fmtDC(today())}`, { size: 9, color: [200, 225, 238], align: "right" });
  y = 150;

  const rotulo = (t: string) => {
    doc.text(M, y, t.toUpperCase(), { size: 8, bold: true, color: CINZA });
    y += 15;
  };
  const linhas = (t: string, o2: { size?: number; bold?: boolean; color?: [number, number, number] } = {}) => {
    const sz = o2.size ?? 10;
    for (const l of doc.wrap(t, LARG, sz, o2.bold)) {
      cabe(sz + 4);
      doc.text(M, y, l, { ...o2, size: sz });
      y += sz + 4;
    }
  };

  rotulo("Cliente");
  linhas(c?.nome || "—", { size: 13, bold: true });
  if (c?.telefone) linhas(c.telefone, { color: CINZA });
  if (endTxt(c)) linhas(endTxt(c), { color: CINZA });
  y += 10;

  rotulo("Serviço");
  linhas(`${fmtData(o.data)}${o.hora ? " às " + o.hora : ""}${o.concluidaEm ? ` · concluído em ${fmtDC(o.concluidaEm)}` : ""}`);
  y += 14;

  // Tabela de itens
  const cQ = 360, cV = 460;
  const cab = () => {
    doc.text(M, y, "SERVIÇO", { size: 8, bold: true, color: CINZA });
    doc.text(cQ, y, "QTD", { size: 8, bold: true, color: CINZA, align: "right" });
    doc.text(cV, y, "VALOR UN.", { size: 8, bold: true, color: CINZA, align: "right" });
    doc.text(R, y, "SUBTOTAL", { size: 8, bold: true, color: CINZA, align: "right" });
    y += 6;
    doc.line(M, y, R, y, [17, 17, 17], 1);
    y += 15;
  };
  cab();
  for (const it of o.itens) {
    const nome = doc.wrap(it.nome, 220, 10);
    const pg = doc.page;
    cabe(nome.length * 14 + 8);
    if (doc.page !== pg) cab();
    nome.forEach((l, i) => doc.text(M, y + i * 14, l));
    doc.text(cQ, y, qtdTxt(it), { align: "right" });
    doc.text(cV, y, brl(Number(it.preco) || 0), { align: "right" });
    doc.text(R, y, brl(subtotal(it)), { align: "right" });
    y += nome.length * 14 - 4;
    doc.line(M, y, R, y);
    y += 14;
  }
  cabe(50);
  if (o.desconto > 0) {
    doc.text(M, y, "Desconto");
    doc.text(R, y, "− " + brl(o.desconto), { align: "right" });
    y += 18;
  }
  doc.line(M, y - 10, R, y - 10, [17, 17, 17], 1.4);
  y += 6;
  doc.text(M, y, "Total", { size: 14, bold: true });
  doc.text(R, y, brl(o.total), { size: 14, bold: true, align: "right" });
  y += 30;
  const ant = o.pagamento.antecipado || 0;
  if (!pago && ant > 0) {
    cabe(50);
    doc.text(M, y - 8, "Já pago antecipado");
    doc.text(R, y - 8, "− " + brl(ant), { align: "right" });
    y += 12;
    doc.text(M, y, "Falta pagar", { size: 13, bold: true });
    doc.text(R, y, brl(Math.max(0, o.total - ant)), { size: 13, bold: true, align: "right" });
    y += 28;
  }

  if (pago) {
    linhas(
      `Recebemos de ${c?.nome || "—"} a quantia de ${brl(o.total)} (${porExtenso(o.total)}), referente a ${o.itens.map((i) => i.nome).join(", ").toLowerCase()}${forma ? `, pago via ${forma.toLowerCase()}` : ""} em ${fmtDC(o.pagamento.pagoEm)}.`,
      { size: 11 },
    );
  } else {
    linhas(`Pagamento pendente${forma ? ` · forma prevista: ${forma}` : ""}.`, { size: 11, bold: true });
  }
  y += 10;

  cabe(80);
  y += 50;
  doc.line(A4.w / 2 - 130, y, A4.w / 2 + 130, y, [17, 17, 17], 0.8);
  doc.text(A4.w / 2, y + 14, EMPRESA, { size: 10, align: "center" });

  return doc.build();
}
