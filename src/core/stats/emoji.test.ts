import { describe, expect, it } from 'vitest';
import { extractEmojis } from './emoji.ts';

const FE0F = '\u{fe0f}';
const ZWJ = '\u{200d}';
const HEART = '\u{2764}';
const THUMBS_MEDIUM = '\u{1f44d}\u{1f3fd}';
const FLAG_BR = '\u{1f1e7}\u{1f1f7}';
const FAMILY = `\u{1f468}${ZWJ}\u{1f469}${ZWJ}\u{1f467}`;
const DEV_MEDIUM = `\u{1f9d1}\u{1f3fd}${ZWJ}\u{1f4bb}`;
const HEART_ON_FIRE = `${HEART}${FE0F}${ZWJ}\u{1f525}`;
const SCOTLAND = '\u{1f3f4}\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}';
const KEYCAP_1 = `1${FE0F}\u{20e3}`;

describe('extractEmojis', () => {
  it('sem emoji: lista vazia', () => {
    expect(extractEmojis('só texto, 123 #tag *ok*')).toEqual([]);
  });

  it('cada ocorrência conta', () => {
    expect(extractEmojis('😂😂 kkk 😂')).toEqual(['😂', '😂', '😂']);
  });

  it('sequências compostas contam como 1 emoji', () => {
    const text = `${THUMBS_MEDIUM} ${FLAG_BR} ${FAMILY} ${DEV_MEDIUM} ${HEART_ON_FIRE} ${SCOTLAND} ${KEYCAP_1}`;
    expect(extractEmojis(text)).toEqual([
      THUMBS_MEDIUM,
      FLAG_BR,
      FAMILY,
      DEV_MEDIUM,
      HEART_ON_FIRE,
      SCOTLAND,
      KEYCAP_1,
    ]);
  });

  it('bandeiras coladas são separadas de 2 em 2', () => {
    expect(extractEmojis(`${FLAG_BR}${FLAG_BR}`)).toEqual([FLAG_BR, FLAG_BR]);
  });

  it('coração com e sem U+FE0F é a mesma chave', () => {
    expect(extractEmojis(`${HEART} ${HEART}${FE0F}`)).toEqual([HEART + FE0F, HEART + FE0F]);
  });

  it('tecla sem U+FE0F ganha a forma canônica', () => {
    expect(extractEmojis('1\u{20e3}')).toEqual([KEYCAP_1]);
  });

  it('símbolos de texto (©, ®, ™, ‼, setas) não contam; com U+FE0F contam', () => {
    expect(extractEmojis('© ® ™ ‼ ↔ ↔\u{fe0e}')).toEqual([]);
    expect(extractEmojis(`©${FE0F}`)).toEqual([`©${FE0F}`]);
  });

  it('pictograma a partir de U+2600 sem seletor conta (☺, ☀)', () => {
    expect(extractEmojis('☺ ☀')).toEqual([`☺${FE0F}`, `☀${FE0F}`]);
  });

  it('emoji colado em texto', () => {
    expect(extractEmojis('oi😂tudo👍🏽bem')).toEqual(['😂', THUMBS_MEDIUM]);
  });
});
