/**
 * Ordem canônica das pessoas e escolha de vencedores com desempate determinístico.
 *
 * **Desempate (documentado no README):** quando duas ou mais pessoas têm exatamente o mesmo valor,
 * o vencedor é a primeira na ordem canônica e as demais vão para `coWinners`, na mesma ordem.
 * A ordem canônica é:
 * 1. mais mensagens primeiro (`messages` desc; `messages` inválido fica por último);
 * 2. nome em ordem alfabética pt-BR (`localeCompare(…, 'pt-BR')`);
 * 3. por fim, comparação por unidades de código do nome — separa nomes que o `localeCompare`
 *    considera iguais (ex.: "José" em NFC e em NFD), para a ordem ser total.
 *
 * Como a ordem não depende da posição em `stats.people`, embaralhar `people` não muda o resultado.
 */
import type { PersonStats } from '../types.ts';

/** Compara por unidades de código (ordem total e estável entre ambientes). */
const compareCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** `messages` para ordenar: valor inválido (não finito ou negativo) vai para o fim, como −∞. */
const messagesKey = (p: PersonStats): number =>
  Number.isFinite(p.messages) && p.messages >= 0 ? p.messages : Number.NEGATIVE_INFINITY;

/**
 * Ordem canônica: `messages` desc → nome pt-BR → unidades de código.
 * Compara sem subtração, para `messages` inválido não virar `NaN` e quebrar a ordem total.
 */
export function compareCanonical(a: PersonStats, b: PersonStats): number {
  const ma = messagesKey(a);
  const mb = messagesKey(b);
  if (ma !== mb) return ma > mb ? -1 : 1;
  return a.name.localeCompare(b.name, 'pt-BR') || compareCodeUnits(a.name, b.name);
}

/** Cópia de `people` na ordem canônica. */
export function canonicalPeople(people: readonly PersonStats[]): PersonStats[] {
  return [...people].sort(compareCanonical);
}

/** Uma pessoa concorrendo com um valor (sempre finito). */
export interface Contender {
  person: PersonStats;
  value: number;
}

/** Resultado de uma disputa: o melhor valor e quem o alcançou (ordem canônica). */
export interface Podium {
  value: number;
  winners: PersonStats[];
}

/**
 * Melhor valor (`max` ou `min`) e todas as pessoas que o alcançaram, na ordem dos `contenders`
 * (passe-os na ordem canônica). Valores não finitos são ignorados. `null` se ninguém concorre.
 */
export function pickBest(contenders: readonly Contender[], direction: 'max' | 'min'): Podium | null {
  const valid = contenders.filter((c) => Number.isFinite(c.value));
  const first = valid[0];
  if (!first) return null;
  let best = first.value;
  for (const c of valid) {
    if (direction === 'max' ? c.value > best : c.value < best) best = c.value;
  }
  return { value: best, winners: valid.filter((c) => c.value === best).map((c) => c.person) };
}
