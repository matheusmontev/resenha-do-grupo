import { describe, expect, it } from 'vitest';
import { checkChatStats } from '../invariants.ts';
import type { ParsedChat } from '../types.ts';
import { computeStats } from './index.ts';
import { randomChat } from './test-helpers.ts';
import { edgeConditions, messy, oracle } from './test-oracle.ts';

/** Confere o motor contra o oráculo independente (`test-oracle.ts`) e o validador. */
function checkAgainstOracle(input: ParsedChat): void {
  const s = computeStats(input);
  expect(checkChatStats(s)).toEqual([]);
  const o = oracle(input);
  for (const p of s.people) {
    expect([p.name, p.conversationStarts]).toEqual([p.name, o.starts.get(p.name) ?? 0]);
    expect([p.name, p.medianReplyMinutes]).toEqual([p.name, o.median(o.gaps.get(p.name))]);
  }
  expect(s.replyPairs).toEqual(o.pairList);
  expect(s.busiestDay).toEqual(o.busiest);
  expect(s.heatmap).toEqual(o.heat);
  expect(s.longestSilence).toEqual(o.silence);
}

const cases = [
  { seed: 1, messages: 2, people: 2 },
  { seed: 2, messages: 3, people: 2 },
  { seed: 3, messages: 25, people: 2 },
  { seed: 4, messages: 400, people: 2 },
  { seed: 5, messages: 5_000, people: 2 },
  { seed: 6, messages: 3, people: 3 },
  { seed: 7, messages: 60, people: 4 },
  { seed: 8, messages: 800, people: 5 },
  { seed: 9, messages: 3_000, people: 8 },
  { seed: 10, messages: 10_000, people: 12 },
];

describe('conversas sintéticas aleatórias (semente fixa) × oráculo independente', () => {
  it.each(cases)('semente $seed: $messages mensagens, $people pessoas', ({ seed, messages, people }) => {
    const input = randomChat({ seed, messages, people });
    checkAgainstOracle(input);
    const s = computeStats(input);
    expect(s.totals.messages).toBe(messages);
    expect(s.totals.participants).toBe(people);
    expect(s.isGroup).toBe(people > 2);
  });

  it.each(cases.filter((c) => c.messages >= 25))(
    'semente $seed bagunçada (6 h exatas, 6 h − 1 ms, fora de ordem)',
    ({ seed, messages, people }) => {
      const input = messy(seed, messages, people);
      // As condições anunciadas estão mesmo na entrada (item 6 do ciclo 3).
      const edges = edgeConditions(input);
      expect(edges.sixHours).toBeGreaterThanOrEqual(1);
      expect(edges.sixHoursMinus1ms).toBeGreaterThanOrEqual(1);
      expect(edges.inversions).toBeGreaterThanOrEqual(1);
      checkAgainstOracle(input);
    },
  );

  it('mesma semente → mesmo resultado', () => {
    const a = computeStats(randomChat({ seed: 42, messages: 2_000, people: 6 }));
    const b = computeStats(randomChat({ seed: 42, messages: 2_000, people: 6 }));
    expect(a).toEqual(b);
  });
});

describe('desempenho', () => {
  it('100 mil mensagens: melhor de 3 execuções abaixo de 2 s (E6)', () => {
    const chat = randomChat({ seed: 2026, messages: 100_000, people: 8 });
    const times: number[] = [];
    let last: ReturnType<typeof computeStats> | undefined;
    for (let run = 0; run < 3; run++) {
      const t0 = performance.now();
      last = computeStats(chat);
      times.push(performance.now() - t0);
    }
    const best = Math.min(...times);
    console.info(
      `computeStats(100 mil mensagens): ${times.map((t) => t.toFixed(0)).join(' / ')} ms (melhor ${best.toFixed(0)} ms)`,
    );
    expect(checkChatStats(last!)).toEqual([]);
    expect(best).toBeLessThan(2_000);
  }, 30_000);
});
