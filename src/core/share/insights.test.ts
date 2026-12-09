import { describe, expect, it } from 'vitest';
import { reportGrupo } from '../../mocks/index.ts';
import { buildTrophyCards } from './insights.ts';
import { CARD_TONES, STORY_SCREEN_IDS } from './image.ts';

describe('buildTrophyCards', () => {
  const cards = buildTrophyCards(reportGrupo);

  it('gera um card por troféu, na mesma ordem', () => {
    expect(cards).toHaveLength(reportGrupo.trophies.length);
    cards.forEach((card, i) => {
      expect(card.title).toBe(reportGrupo.trophies[i]!.title);
      expect(card.emoji).toBe(reportGrupo.trophies[i]!.emoji);
      expect(card.subtitle).toBe(reportGrupo.trophies[i]!.phrase);
    });
  });

  it('usa um id de tela válido e um tom que existe em CARD_TONES', () => {
    for (const card of cards) {
      expect(STORY_SCREEN_IDS).toContain(card.id);
      expect(Object.keys(CARD_TONES)).toContain(card.tone);
    }
  });

  it('mostra o vencedor, os empatados e o valor que decidiu', () => {
    const trophy = reportGrupo.trophies[0]!;
    const rows = cards[0]!.rows;
    expect(rows[0]).toEqual({ emoji: '🏆', name: trophy.winner, value: 'vencedor(a)' });
    trophy.coWinners.forEach((name, i) => {
      expect(rows[1 + i]).toEqual({ emoji: '🤝', name, value: 'empate' });
    });
    expect(rows.at(-1)).toEqual({ emoji: '📊', name: trophy.valueLabel, value: 'o que decidiu' });
  });

  it('não leva palavras da conversa (topWords) para o card', () => {
    const text = JSON.stringify(cards);
    for (const person of reportGrupo.stats.people) {
      for (const word of person.topWords) {
        expect(text).not.toContain(`"${word.key}"`);
      }
    }
  });
});
