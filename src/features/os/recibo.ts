import { EMPRESA, FORMAS, UNID, brl, endTxt, fmtData, fmtDC, numOS, today } from "@/lib/format";
import type { Cliente, OS } from "@/types/domain";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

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
  const linhas = [
    `*${EMPRESA} · ${numOS(o.numero)}*`,
    c?.nome ? `Cliente: ${c.nome}` : null,
    `Data: ${fmtData(o.data)}${o.hora ? " às " + o.hora : ""}`,
    "",
    ...o.itens.map((it) => `• ${it.nome} (${qtdTxt(it)}): ${brl(subtotal(it))}`),
    o.desconto > 0 ? `Desconto: − ${brl(o.desconto)}` : null,
    `*Total: ${brl(o.total)}*`,
    "",
    pago
      ? `Pagamento recebido em ${fmtDC(o.pagamento.pagoEm)}${FORMAS[o.pagamento.forma] ? " (" + FORMAS[o.pagamento.forma] + ")" : ""}. Obrigado!`
      : `Pagamento: pendente${FORMAS[o.pagamento.forma] ? " (" + FORMAS[o.pagamento.forma] + ")" : ""}.`,
  ];
  return linhas.filter((l) => l !== null).join("\n");
}

/** Documento HTML do recibo (se pago) ou da ordem de serviço, pronto para imprimir/salvar em PDF. */
export function htmlRecibo(o: OS, c: Cliente | undefined, equipe: string): string {
  const pago = o.pagamento.status === "pago";
  const titulo = pago ? "Recibo" : "Ordem de serviço";
  const forma = FORMAS[o.pagamento.forma] || "";
  const servicos = o.itens.map((i) => i.nome).join(", ");
  const linhas = o.itens
    .map((it) => `<tr><td>${esc(it.nome)}</td><td class="n">${esc(qtdTxt(it))}</td><td class="n">${esc(brl(Number(it.preco) || 0))}</td><td class="n">${esc(brl(subtotal(it)))}</td></tr>`)
    .join("");

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(`${titulo} ${numOS(o.numero)} - ${c?.nome || ""}`)}</title>
<style>
*{box-sizing:border-box}body{font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111;margin:0;padding:24px;max-width:780px;margin-inline:auto}
header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:16px}
h1{font-size:22px;margin:0}h2{font-size:18px;margin:0;text-align:right}.muted{color:#555}.small{font-size:12px}
.box{border:1px solid #ccc;border-radius:6px;padding:10px 12px;margin-bottom:14px}.lbl{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#666}
table{width:100%;border-collapse:collapse;margin-bottom:14px}th,td{padding:7px 6px;border-bottom:1px solid #ddd;text-align:left}th{font-size:12px;color:#555}.n{text-align:right;white-space:nowrap}
tfoot td{border-bottom:0}.tot td{font-weight:700;font-size:16px;border-top:2px solid #111}
.decl{margin:18px 0}.ass{margin-top:56px;display:flex;justify-content:center}.ass div{border-top:1px solid #111;padding-top:4px;min-width:280px;text-align:center}
.bar{display:flex;gap:8px;justify-content:flex-end;margin-bottom:16px}.bar button{font:inherit;padding:8px 14px;border-radius:6px;border:1px solid #111;background:#111;color:#fff;cursor:pointer}.bar button.sec{background:#fff;color:#111}
@media print{body{padding:0}.bar{display:none}}
</style></head><body>
<div class="bar"><button class="sec" onclick="window.close()">Fechar</button><button onclick="window.print()">Imprimir / salvar PDF</button></div>
<header><div><h1>${esc(EMPRESA)}</h1></div><div><h2>${esc(titulo)}</h2><div class="muted" style="text-align:right">${esc(numOS(o.numero))}</div></div></header>
<div class="box"><div class="lbl">Cliente</div><b>${esc(c?.nome || "—")}</b>
${c?.telefone ? `<div class="small">${esc(c.telefone)}</div>` : ""}${endTxt(c) ? `<div class="small">${esc(endTxt(c))}</div>` : ""}</div>
<div class="box"><div class="lbl">Serviço</div>${esc(fmtData(o.data))}${o.hora ? " às " + esc(o.hora) : ""}${o.concluidaEm ? ` · concluído em ${esc(fmtDC(o.concluidaEm))}` : ""}
${equipe ? `<div class="small muted">Equipe: ${esc(equipe)}</div>` : ""}</div>
<table><thead><tr><th>Serviço</th><th class="n">Qtd</th><th class="n">Valor un.</th><th class="n">Subtotal</th></tr></thead><tbody>${linhas}</tbody>
<tfoot>${o.desconto > 0 ? `<tr><td colspan="3">Desconto</td><td class="n">− ${esc(brl(o.desconto))}</td></tr>` : ""}
<tr class="tot"><td colspan="3">Total</td><td class="n">${esc(brl(o.total))}</td></tr></tfoot></table>
${
  pago
    ? `<p class="decl">Recebemos de <b>${esc(c?.nome || "—")}</b> a quantia de <b>${esc(brl(o.total))}</b> (${esc(porExtenso(o.total))}), referente a ${esc(servicos.toLowerCase())}${forma ? `, pago via ${esc(forma.toLowerCase())}` : ""} em ${esc(fmtDC(o.pagamento.pagoEm))}.</p>`
    : `<p class="decl"><b>Pagamento pendente</b>${forma ? ` · forma prevista: ${esc(forma)}` : ""}.</p>`
}
${o.obs ? `<div class="box"><div class="lbl">Observações</div><div style="white-space:pre-wrap">${esc(o.obs)}</div></div>` : ""}
<div class="ass"><div>${esc(EMPRESA)}</div></div>
<p class="small muted" style="text-align:center;margin-top:24px">Emitido em ${esc(fmtDC(today()))}</p>
</body></html>`;
}

/** Abre o recibo numa nova aba (o usuário imprime ou salva em PDF pelo navegador). */
export function abrirRecibo(o: OS, c: Cliente | undefined, equipe: string): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.open();
  w.document.write(htmlRecibo(o, c, equipe));
  w.document.close();
  return true;
}
