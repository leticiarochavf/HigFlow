import { digits, norm } from "@/lib/format";
import type { Cliente } from "@/types/domain";

/**
 * Busca de cliente: sem diferenciar maiúsculas/acentos, por trecho em qualquer posição.
 * - Texto: cada palavra digitada precisa aparecer no nome ou bairro ("val" acha VALÉRIA; "maria silva" acha MARIA DA SILVA).
 * - Números (sem letras): compara só os dígitos com telefone e CPF, com ou sem máscara.
 */
export function clienteBate(c: Pick<Cliente, "nome" | "bairro" | "telefone" | "cpf">, q: string): boolean {
  const t = norm(q).trim();
  if (!t) return true;
  if (!/[a-z]/.test(t)) {
    const d = digits(t);
    if (d) return digits(c.telefone).includes(d) || digits(c.cpf).includes(d);
  }
  const alvo = norm(`${c.nome} ${c.bairro}`);
  return t.split(/\s+/).every((p) => alvo.includes(p));
}
