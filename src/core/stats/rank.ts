import type { Count } from '../types.ts';
import { MINUTE_MS } from './constants.ts';

/** Comparador de nomes do contrato (`localeCompare` pt-BR). */
const collator = new Intl.Collator('pt-BR');

/** Comparação por code unit (desempate final, para a ordem nunca depender do motor de ordenação). */
export function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Comparação de nomes do contrato (`localeCompare` pt-BR); 0 para nomes equivalentes (NFC × NFD). */
export function collate(a: string, b: string): number {
  return collator.compare(a, b);
}

/** Comparador de nomes pt-BR com desempate final por code unit (nunca dá 0 para nomes diferentes). */
export function compareNames(a: string, b: string): number {
  return collate(a, b) || compareCodeUnits(a, b);
}

/** Soma 1 (ou `amount`) a `key` no mapa. */
export function increment<K>(map: Map<K, number>, key: K, amount = 1): void {
  map.set(key, (map.get(key) ?? 0) + amount);
}

/**
 * Top `limit` de um mapa de contagens: `count` desc; empate → a chave que apareceu primeiro na conversa, na
 * ordem cronológica estável (ordem de inserção no `Map`, preservada pelo `sort` estável). Só entram chaves
 * com `count ≥ 1`.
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

/**
 * Mediana dos intervalos de resposta (em ms), em minutos com 1 casa; `null` se a lista estiver vazia.
 * Com quantidade par, é a média dos 2 do meio.
 *
 * Depois de arredondar, o valor é limitado ao maior intervalo de resposta da pessoa, truncado em 1 casa
 * (E2): assim a mediana nunca passa do maior silêncio da conversa e nunca vira 360 (respostas têm pausa
 * < 6 h). Ex.: uma única resposta de 3 s (0,05 min) dá 0, não 0,1; uma de 6 h − 1 s dá 359,9.
 */
export function medianMinutes(gapsMs: readonly number[]): number | null {
  if (gapsMs.length === 0) return null;
  const sorted = Float64Array.from(gapsMs).sort();
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  const maxGap = sorted[sorted.length - 1]!;
  // `maxGap / (MINUTE_MS / 10)` em vez de `(maxGap / MINUTE_MS) * 10`: uma divisão só, sem erro de arredondamento.
  return Math.min(round(median / MINUTE_MS, 1), Math.floor(maxGap / (MINUTE_MS / 10)) / 10);
}
