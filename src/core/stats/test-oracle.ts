/**
 * Oráculo independente para os testes do motor (escrito pelo Testador no PR #4): recalcula campos por um
 * caminho diferente do motor. Também gera conversas 'bagunçadas' (pausas de 6 h exatas, 6 h − 1 ms e
 * mensagens fora de ordem). Só para testes; não é usado pelo app.
 */
import type { Message, ParsedChat } from '../types.ts';
import { randomChat, seededRandom } from './test-helpers.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const SIX_HOURS = 6 * HOUR;

/**
 * Recalcula vários campos por um caminho diferente do motor:
 * - D3 por SEGMENTAÇÃO (corta a conversa em trechos nas pausas ≥ 6 h e conta trocas de autor
 *   dentro de cada trecho), em vez de olhar só a mensagem anterior;
 * - calendário com `Date#getUTC*` e `toISOString` (o motor usa aritmética de índice de dia);
 * - mediana por ordenação simples em minutos, limitada ao maior intervalo de resposta (E2).
 */
export function oracle(input: ParsedChat) {
  const msgs = input.messages
    .map((m, i) => ({ m, i }))
    .sort((a, b) => a.m.ts - b.m.ts || a.i - b.i)
    .map((x) => x.m);
  const segments: Message[][] = [];
  for (const m of msgs) {
    const seg = segments.at(-1);
    const last = seg?.at(-1);
    if (!seg || !last || m.ts - last.ts >= SIX_HOURS) segments.push([m]);
    else seg.push(m);
  }
  const starts = new Map<string, number>();
  const gaps = new Map<string, number[]>();
  const pairs = new Map<string, number>();
  for (const seg of segments) {
    starts.set(seg[0]!.author, (starts.get(seg[0]!.author) ?? 0) + 1);
    for (let i = 1; i < seg.length; i++) {
      const a = seg[i - 1]!;
      const b = seg[i]!;
      if (a.author === b.author) continue;
      gaps.set(b.author, [...(gaps.get(b.author) ?? []), (b.ts - a.ts) / MIN]);
      const k = `${b.author}|${a.author}`;
      pairs.set(k, (pairs.get(k) ?? 0) + 1);
    }
  }
  const median = (xs: number[] | undefined): number | null => {
    if (!xs?.length) return null;
    const s = [...xs].sort((x, y) => x - y);
    const n = s.length;
    const v = n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
    // E2: 1 casa, nunca acima do maior intervalo de resposta (truncado em 1 casa).
    return Math.min(Math.round(v * 10) / 10, Math.floor(s[n - 1]! * 10) / 10);
  };
  const perDate = new Map<string, number>();
  const heat = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const m of msgs) {
    const d = new Date(m.ts);
    const iso = d.toISOString().slice(0, 10);
    perDate.set(iso, (perDate.get(iso) ?? 0) + 1);
    heat[d.getUTCDay()]![d.getUTCHours()]!++;
  }
  let busiest = { date: '', count: -1 };
  for (const [date, count] of [...perDate].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (count > busiest.count) busiest = { date, count };
  }
  let silence = { start: msgs[0]!.ts, end: msgs[0]!.ts, hours: 0 };
  let best = -1;
  for (let i = 1; i < msgs.length; i++) {
    const g = msgs[i]!.ts - msgs[i - 1]!.ts;
    if (g > best) {
      best = g;
      silence = { start: msgs[i - 1]!.ts, end: msgs[i]!.ts, hours: g / HOUR };
    }
  }
  const pairList = [...pairs]
    .map(([k, count]) => {
      const [from = '', to = ''] = k.split('|');
      return { from, to, count };
    })
    .sort(
      (a, b) =>
        b.count - a.count || a.from.localeCompare(b.from, 'pt-BR') || a.to.localeCompare(b.to, 'pt-BR'),
    )
    .slice(0, 20);
  return { starts, gaps, median, pairList, busiest, heat, silence };
}

/** Embaralha um pouco (troca vizinhos) e injeta pausas de exatamente 6 h e 6 h − 1 ms. */
export function messy(seed: number, messages: number, people: number): ParsedChat {
  const base = randomChat({ seed, messages, people });
  const rand = seededRandom(seed * 7919);
  const list = base.messages.map((m) => ({ ...m }));
  let shift = 0;
  for (let i = 1; i < list.length; i++) {
    const r = rand();
    if (r < 0.01)
      shift += SIX_HOURS - (list[i]!.ts + shift - list[i - 1]!.ts); // pausa de exatamente 6 h
    else if (r < 0.02) shift += SIX_HOURS - 1 - (list[i]!.ts + shift - list[i - 1]!.ts); // 6 h − 1 ms
    list[i]!.ts += shift;
  }
  for (let i = 1; i < list.length; i++) {
    if (rand() < 0.02) [list[i - 1], list[i]] = [list[i]!, list[i - 1]!]; // fora de ordem
  }
  return { ...base, messages: list };
}
