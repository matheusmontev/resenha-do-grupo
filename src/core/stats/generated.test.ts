import { describe, expect, it } from 'vitest';
import { checkChatStats } from '../invariants.ts';
import type { ParsedChat } from '../types.ts';
import { computeStats, CONVERSATION_GAP_MS } from './index.ts';
import { randomChat } from './test-helpers.ts';

/** Referência ingênua da D3 (inícios, respostas por par e por pessoa), independente do motor. */
function naiveD3(chat: ParsedChat) {
  const starts = new Map<string, number>();
  const replies = new Map<string, number>();
  const pairs = new Map<string, number>();
  chat.messages.forEach((m, i) => {
    const prev = chat.messages[i - 1];
    if (!prev || m.ts - prev.ts >= CONVERSATION_GAP_MS) starts.set(m.author, (starts.get(m.author) ?? 0) + 1);
    else if (prev.author !== m.author) {
      replies.set(m.author, (replies.get(m.author) ?? 0) + 1);
      const key = `${m.author} > ${prev.author}`;
      pairs.set(key, (pairs.get(key) ?? 0) + 1);
    }
  });
  return { starts, replies, pairs };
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

describe('conversas sintéticas aleatórias (semente fixa)', () => {
  it.each(cases)('semente $seed: $messages mensagens, $people pessoas', ({ seed, messages, people }) => {
    const chat = randomChat({ seed, messages, people });
    const stats = computeStats(chat);
    expect(checkChatStats(stats)).toEqual([]);
    expect(stats.totals.messages).toBe(messages);
    expect(stats.totals.participants).toBe(people);
    expect(stats.isGroup).toBe(people > 2);

    // D3 confere com a referência ingênua (replyPairs completa com até 5 pessoas).
    const naive = naiveD3(chat);
    for (const p of stats.people) expect(p.conversationStarts).toBe(naive.starts.get(p.name) ?? 0);
    if (people <= 5) {
      const fromStats = new Map(stats.replyPairs.map((r) => [`${r.from} > ${r.to}`, r.count]));
      expect(fromStats).toEqual(naive.pairs);
    }
    for (const p of stats.people) {
      expect(p.medianReplyMinutes === null).toBe(!naive.replies.get(p.name));
    }
  });

  it('mesma semente → mesmo resultado', () => {
    const a = computeStats(randomChat({ seed: 42, messages: 2_000, people: 6 }));
    const b = computeStats(randomChat({ seed: 42, messages: 2_000, people: 6 }));
    expect(a).toEqual(b);
  });
});

describe('desempenho', () => {
  it('100 mil mensagens em menos de 1,5 s', () => {
    const chat = randomChat({ seed: 2026, messages: 100_000, people: 8 });
    computeStats(randomChat({ seed: 1, messages: 2_000, people: 8 })); // aquecimento do JIT
    const t0 = performance.now();
    const stats = computeStats(chat);
    const elapsed = performance.now() - t0;
    console.info(`computeStats(100 mil mensagens): ${elapsed.toFixed(0)} ms`);
    expect(checkChatStats(stats)).toEqual([]);
    expect(elapsed).toBeLessThan(1_500);
  });
});
