import { describe, expect, it } from 'vitest';
import { analyzeText, countChars, isLaughToken, isQuestion, toKey } from './text.ts';

describe('analyzeText: palavras', () => {
  it('conta todas as palavras, mas o ranking tira stopwords, palavras curtas e números', () => {
    expect(analyzeText('Oi gente, tudo bem com vocês? Chego em 10 minutos')).toEqual({
      words: 10,
      keys: ['gente', 'chego', 'minutos'],
      laugh: false,
    });
  });

  it('link e menção valem 1 palavra cada e nunca entram no ranking', () => {
    const r = analyzeText(
      'Fala @\u{2068}Ana Paula\u{2069} e @5511999990000, vejam https://exemplo.com/a?b=1 galera',
    );
    expect(r.words).toBe(7); // fala, @Ana Paula, e, @5511…, vejam, link, galera
    expect(r.keys).toEqual(['fala', 'vejam', 'galera']);
  });

  it('www. também é link', () => {
    expect(analyzeText('www.exemplo.com.br')).toEqual({ words: 1, keys: [], laugh: false });
  });

  it('chave em minúsculas, com acento, hífen e apóstrofo', () => {
    expect(analyzeText("ÔNIBUS ônibus Guarda-Chuva d'água").keys).toEqual([
      'ônibus',
      'ônibus',
      'guarda-chuva',
      "d'água",
    ]);
  });

  it('acento decomposto (NFD) vira a mesma chave que o composto (NFC)', () => {
    expect(toKey('Pa\u{0303}o')).toBe(toKey('Pão'));
    expect(analyzeText('Pa\u{0303}o pão').keys).toEqual(['pão', 'pão']);
  });

  it('emojis, pontuação e o dígito de uma tecla não são palavras', () => {
    expect(analyzeText('😂😂 !!! 1\u{fe0f}\u{20e3} ...')).toEqual({ words: 0, keys: [], laugh: false });
  });

  it('texto vazio', () => {
    expect(analyzeText('')).toEqual({ words: 0, keys: [], laugh: false });
  });

  it('palavras de outras escritas também contam', () => {
    expect(analyzeText('Привет мир')).toEqual({ words: 2, keys: ['привет', 'мир'], laugh: false });
  });
});

describe('risadas', () => {
  it.each([
    'kkk',
    'kkkkkkkk',
    'kkkkj',
    'ksks',
    'sksksk',
    'rs',
    'rsrsrs',
    'haha',
    'hahahah',
    'hehe',
    'hihi',
    'ahahah',
    'huahua',
    'aushaush',
    'huashuashuas',
  ])('%s é risada', (token) => {
    expect(isLaughToken(token)).toBe(true);
  });

  it.each(['kk', 'kss', 'ha', 'he', 'casa', 'hush', 'rss', 'sushi', 'kaka'])('%s não é risada', (token) => {
    expect(isLaughToken(token)).toBe(false);
  });

  it('risada em maiúsculas e com pontuação conta; a risada sai do ranking e a mensagem conta 1 vez', () => {
    expect(analyzeText('KKKKKKK que isso, hahaha!!!')).toEqual({ words: 4, keys: [], laugh: true });
  });

  it('palavra que contém risada não é risada', () => {
    expect(analyzeText('kkkcasa').laugh).toBe(false);
  });
});

describe('isQuestion', () => {
  it('detecta ? no texto', () => {
    expect(isQuestion('vamos?')).toBe(true);
    expect(isQuestion('vamos')).toBe(false);
  });

  it('ignora o ? de query string em links', () => {
    expect(isQuestion('olha https://exemplo.com/busca?q=1')).toBe(false);
    expect(isQuestion('viu https://exemplo.com/busca?q=1 ?')).toBe(true);
  });
});

describe('countChars (code points)', () => {
  it('conta code points', () => {
    expect(countChars('')).toBe(0);
    expect(countChars('pão')).toBe(3);
    expect(countChars('😂')).toBe(1);
    expect(countChars('👍🏽')).toBe(2);
    expect(countChars('a\nb')).toBe(3);
  });

  it('surrogate solto conta como 1', () => {
    expect(countChars('a\u{d83d}')).toBe(2);
  });
});
