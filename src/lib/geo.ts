import { coordsDe, endTxt } from "@/lib/format";
import type { Cliente } from "@/types/domain";

export type Ponto = { lat: number; lng: number };

/** Distância em linha reta (km) entre dois pontos. */
export function kmEntre(a: Ponto, b: Ponto): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const pontoDe = (c: Partial<Cliente> | null | undefined): Ponto | null =>
  c && typeof c.lat === "number" && typeof c.lng === "number" ? { lat: c.lat, lng: c.lng } : null;

/**
 * Converte o endereço do cliente em coordenadas, sem custo:
 * 1º tenta as coordenadas do link do Maps; 2º consulta o OpenStreetMap (Nominatim, limite 1 consulta/s).
 */
export async function geocodificar(c: Partial<Cliente>): Promise<Ponto | null> {
  const dm = coordsDe(c.mapsUrl);
  if (dm) {
    const [lat, lng] = dm.split(",").map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }
  // só a cidade levaria todos ao centro: exige rua ou bairro
  if (!String(c.endereco || "").trim() && !String(c.bairro || "").trim()) return null;
  const tentativas = [endTxt(c), c.bairro ? [c.bairro, c.cidade].filter(Boolean).join(", ") : ""].filter((q, i, a) => q && a.indexOf(q) === i);
  for (const q of tentativas) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`;
      const r = await fetch(url, { headers: { "Accept-Language": "pt-BR" }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) continue;
      const j = (await r.json()) as Array<{ lat: string; lon: string }>;
      if (j[0]) return { lat: Number(j[0].lat), lng: Number(j[0].lon) };
    } catch {
      /* sem rede ou limite: tenta a próxima */
    }
    await new Promise((ok) => setTimeout(ok, 1100));
  }
  return null;
}
