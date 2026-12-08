/**
 * Ponta a ponta: `ParsedChat` → `computeStats` (Tarefa 3) → `buildReport` → `checkReport`.
 *
 * O parser (Tarefa 2) ainda não está na integração e `tests/fixtures/` ainda não tem conversas, então o
 * `ParsedChat` é montado com os helpers de teste das estatísticas. Quando o parser entrar, troque a
 * montagem por `readExport`/`parseChat` sobre as fixtures sintéticas.
 */
import { describe, expect, it } from 'vitest';
import { checkReport } from '../invariants.ts';
import { computeStats } from '../stats/index.ts';
import { at, chat, event, media, msg, randomChat } from '../stats/test-helpers.ts';
import type { Message, ParsedChat } from '../types.ts';
import { FAVORITE_WORD_LABEL, buildReport } from './index.ts';

const SENTINEL = 'qzxsentinela';

/** Conversa escrita à mão: grupo com mídia, risadas, madrugada, resposta rápida e uma palavra-sentinela. */
function handmadeGroup(): ParsedChat {
  const messages: Message[] = [];
  const day = (d: number, hh: string) => `2024-05-${String(d).padStart(2, '0')} ${hh}`;
  for (let d = 1; d <= 9; d++) {
    messages.push(msg('Ana Paula', day(d, '08:00'), `bom dia ${SENTINEL} ${SENTINEL} pessoal`));
    messages.push(msg('🔥 Bia', day(d, '08:01'), `kkkkkk ${SENTINEL} 😂😂`));
    messages.push(media('+55 11 98765-4321', day(d, '08:05'), 'audio'));
    messages.push(media('+55 11 98765-4321', day(d, '08:06'), 'audio'));
    messages.push(msg('Ana Paula', day(d, '08:07'), `alguém vai ${SENTINEL}?`));
    messages.push(msg('🔥 Bia', day(d, '23:50'), 'kkk boa noite'));
    if (d % 3 === 0) messages.push(media('🔥 Bia', day(d, '23:55'), 'sticker'));
  }
  messages.push(msg('Zé', day(9, '23:58'), 'oi'));
  messages.sort((a, b) => a.ts - b.ts);
  return chat(messages, {
    isGroup: true,
    title: 'Grupo de teste',
    events: [{ ...event(day(1, '07:00'), 'renamed'), raw: `mudou o nome para ${SENTINEL}` }],
  });
}

describe('ponta a ponta: computeStats → buildReport', () => {
  it('conversa escrita à mão passa em checkReport e não vaza palavras nem raw', () => {
    const stats = computeStats(handmadeGroup());
    const report = buildReport(stats);
    expect(checkReport(report)).toEqual([]);
    expect(report.trophies.length).toBeGreaterThan(3);
    expect(JSON.stringify(report.trophies)).not.toContain('qzx');
    expect(JSON.stringify(report.profiles.map((p) => p.archetype))).not.toContain('qzx');
    for (const p of report.profiles) {
      for (const h of p.highlights) if (h.label !== FAVORITE_WORD_LABEL) expect(h.value).not.toContain('qzx');
    }
    // Controle: a sentinela chegou mesmo ao motor (senão o teste acima não provaria nada).
    expect(stats.topWords.map((w) => w.key)).toContain(SENTINEL);
  });

  it.each(
    Array.from({ length: 24 }, (_, i) => ({
      seed: 900 + i,
      people: i % 4 === 0 ? 2 : 3 + (i % 10),
      messages: 150 + (i % 6) * 200,
    })),
  )('randomChat seed $seed ($people pessoas, $messages mensagens) passa em checkReport', (opts) => {
    const report = buildReport(computeStats(randomChat(opts)));
    expect(checkReport(report)).toEqual([]);
    expect(report.profiles).toHaveLength(opts.people);
  });

  it('dupla escrita à mão: checkReport e nenhum troféu só de grupo', () => {
    const messages: Message[] = [];
    for (let d = 1; d <= 6; d++) {
      const date = `2024-06-0${d}`;
      messages.push(msg('Lia', `${date} 07:30`, 'bom dia te amo ❤️'));
      messages.push(msg('Téo', `${date} 07:40`, 'bom dia'));
      messages.push(msg('Lia', `${date} 22:00`, 'boa noite saudade'));
      messages.push(msg('Téo', `${date} 22:05`, 'boa noite'));
    }
    const stats = computeStats(chat(messages, { isGroup: false }));
    const report = buildReport(stats);
    expect(checkReport(report)).toEqual([]);
    expect(at('2024-06-01 07:30')).toBe(stats.range.start);
    expect(report.trophies.map((t) => t.id)).not.toContain('abre-alas');
    // Oráculo concreto: as chaves de `pair.*` são os nomes, e o resultado é o que `computeStats` produz.
    const byId = (id: string) => report.trophies.find((t) => t.id === id);
    expect(byId('carinho')).toMatchObject({ winner: 'Lia', value: 12, coWinners: [] });
    expect(byId('puxa-assunto')).toMatchObject({ winner: 'Lia', coWinners: [] });
    expect(JSON.stringify(report.trophies)).not.toMatch(/grupo/);
  });
});
