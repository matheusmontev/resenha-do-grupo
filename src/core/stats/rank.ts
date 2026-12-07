import type { Count } from '../types.ts';
import { CONVERSATION_GAP_MS, MINUTE_MS } from './constants.ts';

/** Comparador de nomes do contrato (`localeCompare` pt-BR), com desempate por code unit para nunca dar 0. */
const collator = new Intl.Collator('pt-BR');
export function compareNames(a: string, b: string): number {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

/** Soma 1 (ou `amount`) a `key` no mapa. */
export function increment<K>(map: Map<K, number>, key: K, amount = 1): void {
  map.set(key, (map.get(key) ?? 0) + amount);
}

/**
 * Top `limit` de um mapa de contagens: `count` desc; empate → a chave que apareceu primeiro na conversa
 * (ordem de inserção no `Map`, preservada pelo `sort` estável). Só entram chaves com `count ≥ 1`.
 */
export function topCounts(counts: ReadonlyMap<string, number>, limit: number): Count[] {
  const list: Count[] = [];
  for (const [key, count] of counts) if (count >= 1) list.push({ key, count });
  list.sort((a, b) => b.count - a.count);
  return list.slice(0, limit);
}

/** Arredonda para `decimals` casas. */
export function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Maior valor (em minutos, 1 casa) que uma mediana de resposta pode ter: respostas têm pausa < 6 h (D3). */
const MAX_MEDIAN_MINUTES = CONVERSATION_GAP_MS / MINUTE_MS - 0.1;

/**
 * Mediana dos intervalos de resposta (em ms), em minutos com 1 casa; `null` se a lista estiver vazia.
 * Com quantidade par, é a média dos 2 do meio. Como toda resposta tem pausa < 6 h, o resultado nunca é
 * arredondado para 360 (fica em no máximo 359,9).
 */
export function medianMinutes(gapsMs: readonly number[]): number | null {
  if (gapsMs.length === 0) return null;
  const sorted = Float64Array.from(gapsMs).sort();
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return Math.min(round(median / MINUTE_MS, 1), MAX_MEDIAN_MINUTES);
}
