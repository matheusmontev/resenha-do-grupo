import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CARD_COLORS,
  CARD_HEIGHT,
  CARD_TONES,
  CARD_WIDTH,
  cardFileName,
  cardTexts,
  drawCard,
  fitText,
  wrapText,
  type StoryCard,
} from './image.ts';
import { createRecordingContext } from './testingContext.ts';

const card: StoryCard = {
  id: 'podio',
  tone: 'laranja',
  kicker: 'Pódio da falação',
  emoji: '🏆',
  title: 'Quem mais falou',
  big: { value: '1.234', label: 'mensagens' },
  rows: [
    { emoji: '🥇', name: 'Ana', value: '600 mensagens', detail: '49% do total' },
    { emoji: '🥈', name: 'Bruno', value: '400 mensagens' },
  ],
  more: '+3 pessoas na resenha',
};

describe('drawCard', () => {
  it('pinta o fundo inteiro de 1080 × 1920 e desenha todos os textos do card', () => {
    expect([CARD_WIDTH, CARD_HEIGHT]).toEqual([1080, 1920]);
    const ctx = createRecordingContext();
    drawCard(ctx, card, { index: 1, total: 6 });
    expect(ctx.rects[0]).toMatchObject({ x: 0, y: 0, w: 1080, h: 1920, fill: '#f97316' });
    const drawn = ctx.texts.map((t) => t.text).join('\n');
    for (const piece of ['PÓDIO DA FALAÇÃO', '🏆', 'Quem mais falou', '1.234', 'Ana', 'Bruno', '2/6']) {
      expect(drawn).toContain(piece);
    }
    expect(drawn).toContain('600 mensagens · 49% do total');
    expect(drawn).toContain('+3 pessoas na resenha');
    // Nada é desenhado fora do card.
    for (const t of ctx.texts) {
      expect(t.y).toBeGreaterThan(0);
      expect(t.y).toBeLessThan(CARD_HEIGHT);
    }
  });

  it('com linhas demais, desenha só as que cabem e resume o resto', () => {
    const many: StoryCard = {
      ...card,
      more: undefined,
      rows: Array.from({ length: 20 }, (_, i) => ({
        emoji: '🙂',
        name: `Pessoa ${i + 1}`,
        value: '1 mensagem',
      })),
    };
    const ctx = createRecordingContext();
    drawCard(ctx, many);
    const names = ctx.texts.filter((t) => t.text.startsWith('Pessoa '));
    expect(names.length).toBeGreaterThan(0);
    expect(names.length).toBeLessThan(20);
    const more = ctx.texts.find((t) => /^\+\d+ na resenha completa$/.test(t.text));
    expect(more?.text).toBe(`+${20 - names.length} na resenha completa`);
    for (const t of ctx.texts) expect(t.y).toBeLessThan(CARD_HEIGHT);
  });

  it('corta nomes longos com reticências para caber na largura', () => {
    const ctx = createRecordingContext();
    const long = 'Pessoa Número 49 da Silva Sauro Albuquerque Pereira de Souza Lima Neto';
    drawCard(ctx, { ...card, rows: [{ emoji: '🥇', name: long, value: '1 mensagem' }] });
    const drawnName = ctx.texts.find((t) => t.text.startsWith('Pessoa Número'));
    expect(drawnName?.text.endsWith('…')).toBe(true);
  });
});

describe('fitText e wrapText', () => {
  const ctx = createRecordingContext();
  ctx.font = '10px sans-serif'; // 5,5 px por caractere

  it('fitText devolve o texto inteiro quando cabe e corta com … quando não cabe', () => {
    expect(fitText(ctx, 'abc', 100)).toBe('abc');
    const cut = fitText(ctx, 'abcdefghijklmnopqrstuvwxyz', 55);
    expect(cut.endsWith('…')).toBe(true);
    expect(ctx.measureText(cut).width).toBeLessThanOrEqual(55);
  });

  it('fitText não parte emojis compostos ao meio', () => {
    const family = '👨‍👩‍👧‍👦';
    const cut = fitText(ctx, `${family}${family}${family}${family}`, 30);
    expect(cut.replace('…', '').length % family.length).toBe(0);
  });

  it('wrapText quebra por palavras e marca a sobra com …', () => {
    expect(wrapText(ctx, 'um dois tres', 1000, 3)).toEqual(['um dois tres']);
    const lines = wrapText(ctx, 'um dois tres quatro cinco seis sete oito', 60, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.endsWith('…')).toBe(true);
    for (const line of lines) expect(ctx.measureText(line).width).toBeLessThanOrEqual(60);
  });
});

describe('cardFileName', () => {
  it('gera nome amigável, sem acentos nem símbolos', () => {
    expect(cardFileName('Família Buscapé 🏠!!', 0, 'capa')).toBe('resenha-familia-buscape-1-capa.png');
    expect(cardFileName(undefined, 5, 'encerramento')).toBe('resenha-conversa-6-encerramento.png');
    expect(cardFileName('🎉🎉', 2, 'trofeus')).toBe('resenha-conversa-3-trofeus.png');
    expect(cardFileName('a'.repeat(80), 1, 'podio')).toBe(`resenha-${'a'.repeat(40)}-2-podio.png`);
  });
});

describe('cardTexts', () => {
  it('lista todos os textos do card', () => {
    expect(cardTexts(card)).toEqual(
      expect.arrayContaining(['Pódio da falação', 'Ana', '49% do total', '+3 pessoas na resenha']),
    );
  });
});

describe('cores do card', () => {
  it('são tokens de src/ui/theme.css (o canvas não lê variáveis CSS)', () => {
    const theme = readFileSync(new URL('../../ui/theme.css', import.meta.url), 'utf8').toLowerCase();
    const colors = [
      ...Object.values(CARD_COLORS),
      ...Object.values(CARD_TONES).flatMap((t) => [t.bg, t.text, t.blob]),
    ];
    for (const color of colors) expect(theme).toContain(color.toLowerCase());
  });
});
