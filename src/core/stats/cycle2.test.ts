/**
 * Regressões do ciclo 2 do PR #4 (itens 1–15 e decisões E1–E6 da consolidação do orquestrador).
 * Cada item tem o lado que precisa mudar e o lado que precisa continuar igual.
 */
import { describe, expect, it } from 'vitest';
import { checkChatStats } from '../invariants.ts';
import type { ChatStats, Message, MessageKind, ParsedChat, PersonStats, SystemEvent } from '../types.ts';
import { canonicalEmoji, extractEmojis } from './emoji.ts';
import { computeStats } from './index.ts';
import { pairFlags } from './pair.ts';
import { at, chat, event, msg } from './test-helpers.ts';
import { analyzeText, isQuestion } from './text.ts';

function stats(...args: Parameters<typeof chat>): ChatStats {
  const result = computeStats(chat(...args));
  expect(checkChatStats(result)).toEqual([]);
  return result;
}
const person = (s: ChatStats, name: string): PersonStats => s.people.find((p) => p.name === name)!;
const raw = (author: string, ts: number, extra: Partial<Message> = {}): Message => ({
  ts,
  author,
  kind: 'text',
  text: 'oi',
  edited: false,
  ...extra,
});
const base = at('2026-03-01 10:00');

const FE0F = '\u{fe0f}';
const ZWJ = '\u{200d}';
const tags = (code: string) => [...code].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
const CANCEL = '\u{e007f}';

describe('item 1 / E3: kind desconhecido', () => {
  it('lança erro claro em vez de contar como texto', () => {
    const input = chat([raw('Ana', base), raw('Bia', base + 60_000, { kind: 'reaction' as MessageKind })]);
    expect(() => computeStats(input)).toThrow(/Mensagem 2 com tipo desconhecido \("reaction"\).*exportar/);
  });

  it('todos os tipos do contrato continuam aceitos', () => {
    const kinds: MessageKind[] = ['text', 'image', 'deleted', 'view_once', 'media_other', 'poll'];
    const s = stats(
      kinds.map((kind, i) => msg(i % 2 ? 'Ana' : 'Bia', `2026-03-01 10:0${i}`, 'oi', { kind })),
    );
    expect(s.totals.messages).toBe(6);
  });
});

describe('item 2 / E1: chave canônica de emoji', () => {
  it('U+FE0F dentro de sequências ZWJ não divide o ranking', () => {
    const heartOnFire = `❤${FE0F}${ZWJ}🔥`;
    expect(extractEmojis(`❤${ZWJ}🔥 ${heartOnFire}`)).toEqual([heartOnFire, heartOnFire]);
    const rainbow = `🏳${FE0F}${ZWJ}🌈`;
    expect(extractEmojis(`🏳${ZWJ}🌈 ${rainbow}`)).toEqual([rainbow, rainbow]);
    const pirate = `🏴${ZWJ}☠${FE0F}`;
    expect(extractEmojis(`🏴${ZWJ}☠ ${pirate}`)).toEqual([pirate, pirate]);
  });

  it('tom de pele é preservado, com ou sem U+FE0F antes dele', () => {
    const victoryMedium = '✌\u{1f3fd}';
    expect(extractEmojis(`✌\u{1f3fd} ✌${FE0F}\u{1f3fd}`)).toEqual([victoryMedium, victoryMedium]);
    // Tons diferentes continuam chaves diferentes; sem tom também.
    expect(extractEmojis('👍 👍🏽 👍🏿')).toEqual(['👍', '👍🏽', '👍🏿']);
  });

  it('tags só ficam nas 3 bandeiras válidas; qualquer outra tag sai da chave', () => {
    const scotland = `🏴${tags('gbsct')}${CANCEL}`;
    const england = `🏴${tags('gbeng')}${CANCEL}`;
    expect(extractEmojis(`${scotland} ${england}`)).toEqual([scotland, england]);
    expect(extractEmojis(`😀${tags('oi')}${CANCEL}`)).toEqual(['😀']);
    expect(extractEmojis(`🏴${tags('gbxyz')}${CANCEL}`)).toEqual(['🏴']);
    expect(canonicalEmoji(`😀${tags('oi')}${CANCEL}`)).toBe('😀');
  });

  it('a chave nunca tem tags soltas nem U+FE0E', () => {
    const keys = extractEmojis(`☺\u{fe0e} ❤${FE0F} 😀${tags('abc')}${CANCEL} 1\u{20e3}`);
    expect(keys).toEqual([`☺${FE0F}`, `❤${FE0F}`, '😀', `1${FE0F}\u{20e3}`]);
    for (const key of keys) expect(key).not.toMatch(/[\u{fe0e}\u{e0000}-\u{e007f}]/u);
  });

  it('no ranking da conversa, as variantes somam na mesma chave', () => {
    const s = stats([
      msg('Ana', '2026-03-01 10:00', `❤${ZWJ}🔥 ❤${FE0F}${ZWJ}🔥`),
      msg('Bia', '2026-03-01 10:01'),
    ]);
    expect(s.topEmojis).toEqual([{ key: `❤${FE0F}${ZWJ}🔥`, count: 2 }]);
  });
});

describe('item 3 / E2: mediana nunca passa do maior silêncio', () => {
  it('resposta de 3 s: mediana 0 (≤ 0,05 min de silêncio), não 0,1', () => {
    const s = stats([raw('Ana', at('2026-03-01 04:59')), raw('Bia', at('2026-03-01 04:59:03'))]);
    expect(person(s, 'Bia').medianReplyMinutes).toBe(0);
    expect(person(s, 'Bia').medianReplyMinutes!).toBeLessThanOrEqual(s.longestSilence.hours * 60);
  });

  it('respostas de minutos inteiros continuam exatas', () => {
    const s = stats([
      raw('Ana', base),
      raw('Bia', base + 5 * 60_000),
      raw('Ana', base + 6 * 60_000),
      raw('Bia', base + 9 * 60_000),
    ]);
    expect(person(s, 'Bia').medianReplyMinutes).toBe(4); // (5 + 3) / 2
    expect(person(s, 'Ana').medianReplyMinutes).toBe(1);
  });

  it('arredonda para cima quando não passa do maior intervalo', () => {
    // Respostas de 1 min 3 s e 2 min 57 s: mediana 2,0; maior intervalo 2,95 → 2,0 fica.
    const s = stats([
      raw('Ana', base),
      raw('Bia', base + 63_000),
      raw('Ana', base + 63_000 + 1000),
      raw('Bia', base + 63_000 + 1000 + 177_000),
    ]);
    expect(person(s, 'Bia').medianReplyMinutes).toBe(2);
  });
});

describe('item 4 / E3: timestamp fora da faixa de Date', () => {
  it('|ts| > 8,64e15 lança erro claro (antes gerava "0NaN-NaN-NaN")', () => {
    const input = chat([raw('Ana', 8.64e15 + 1), raw('Bia', 8.64e15 + 2)]);
    expect(() => computeStats(input)).toThrow(/Mensagem 1 com horário inválido.*exportar/);
    expect(() => computeStats(chat([raw('Ana', base), raw('Bia', Number.POSITIVE_INFINITY)]))).toThrow(
      'Mensagem 2 com horário inválido',
    );
  });

  it('datas normais antes de 1970 continuam aceitas', () => {
    const s = stats([raw('Ana', at('1969-12-31 23:00')), raw('Bia', at('1970-01-01 00:30'))]);
    expect(s.byMonth.map((m) => m.key)).toEqual(['1969-12', '1970-01']);
  });
});

describe('item 5 / E3: conversa a dois com evento de grupo', () => {
  const two = [msg('Ana', '2026-03-01 10:00'), msg('Bia', '2026-03-01 10:01')];

  it.each([
    'created',
    'added',
    'removed',
    'renamed',
    'icon_changed',
    'description_changed',
    'admin_changed',
  ] as const)('isGroup: false com "%s" lança erro', (kind) => {
    const input = chat(two, { isGroup: false, events: [event('2026-03-01 09:00', kind)] });
    expect(() => computeStats(input)).toThrow(/conversa a dois, mas tem um evento de grupo.*exportar/);
  });

  it.each(['joined', 'left', 'encryption_notice', 'security_code_changed', 'other'] as const)(
    'isGroup: false com "%s" continua aceito',
    (kind) => {
      const s = stats(two, { isGroup: false, events: [event('2026-03-01 09:00', kind)] });
      expect(s.pair).toBeDefined();
    },
  );
});

describe('item 6: desempate de replyPairs igual ao validador (nomes equivalentes no pt-BR)', () => {
  it('from equivalentes (NFC × NFD) desempatam por to', () => {
    const nfd = 'Cafe\u{0301}';
    const s = stats([
      raw('Zeca', at('2026-03-01 01:00')),
      raw(nfd, at('2026-03-01 01:01')),
      raw('Bia', at('2026-03-01 10:00')),
      raw('Café', at('2026-03-01 10:01')),
    ]);
    expect(s.replyPairs).toEqual([
      { from: 'Café', to: 'Bia', count: 1 },
      { from: nfd, to: 'Zeca', count: 1 },
    ]);
  });

  it('nomes diferentes continuam pela ordem pt-BR (Álvaro antes de Ana)', () => {
    const s = stats([
      raw('Bia', at('2026-03-01 01:00')),
      raw('Ana', at('2026-03-01 01:01')),
      raw('Bia', at('2026-03-01 10:00')),
      raw('Álvaro', at('2026-03-01 10:01')),
    ]);
    expect(s.replyPairs.map((r) => r.from)).toEqual(['Álvaro', 'Ana']);
  });
});

describe('item 7 / E3: autor vazio', () => {
  it.each(['', '   ', '\t'])('autor %j lança erro', (author) => {
    expect(() => computeStats(chat([raw(author, base), raw('Ana', base + 60_000)]))).toThrow(
      /Mensagem 1 sem autor.*exportar/,
    );
  });

  it('nome com espaço nas pontas continua aceito', () => {
    const s = stats([raw(' Ana ', base), raw('Bia', base + 60_000)]);
    expect(s.people.map((p) => p.name)).toContain(' Ana ');
  });

  it('texto que não é string numa mensagem de texto lança erro', () => {
    const bad = { ...raw('Ana', base), text: undefined } as unknown as Message;
    expect(() => computeStats(chat([bad, raw('Bia', base + 60_000)]))).toThrow('Mensagem 1 sem texto');
  });
});

describe('item 8: pergunta com link', () => {
  it.each([
    ['Você viu (https://example.org)?', true],
    ['Você viu https://exemplo.com?', true],
    ['viu www.exemplo.com.br?!', true],
    ['olha https://exemplo.com/busca?q=1', false],
    ['olha https://exemplo.com/busca?q=1.', false],
    ['olha https://exemplo.com/?', true],
  ] as const)('%j → pergunta = %s', (text, expected) => {
    expect(isQuestion(text)).toBe(expected);
  });

  it('o link continua valendo 1 palavra e a pontuação fica fora dele', () => {
    expect(analyzeText('Você viu (https://example.org)?')).toEqual({
      words: 3,
      keys: ['viu'],
      laugh: false,
    });
  });
});

describe('item 11: dupla — carinho, bom dia e boa noite', () => {
  it.each([
    'te\namo',
    'teamo',
    'te amooo',
    'amo vcs',
    'beijão',
    'bjss',
    'bjo',
    'amorzão',
    'meu\namor',
    '♥️',
    '❣️',
    '🧡',
    '💙',
    'amor https://exemplo.com',
  ])('%j é carinho', (text) => {
    expect(pairFlags(text).love).toBe(true);
  });

  it.each([
    'pelo amor de Deus',
    'PELO AMOR',
    'pelamor',
    'por amor à camisa',
    'https://exemplo.com/amor',
    'www.amor.com.br',
    'gostoso esse bolo',
    'amostra',
  ])('%j não é carinho', (text) => {
    expect(pairFlags(text).love).toBe(false);
  });

  it('"pelo amor de Deus, te amo" ainda conta (o "te amo" fica)', () => {
    expect(pairFlags('pelo amor de Deus, te amo').love).toBe(true);
  });

  it.each(['boa-noite', 'boa\nnoite', 'bom-dia', 'bom\ndia'])('%j é bom dia ou boa noite', (text) => {
    const f = pairFlags(text);
    expect(f.goodMorning || f.goodNight).toBe(true);
  });

  it('link com "bom-dia" não conta', () => {
    expect(pairFlags('https://exemplo.com/bom-dia').goodMorning).toBe(false);
  });
});

describe('item 12 / E4: tokenização', () => {
  it('seletor de variação depois de palavra não corta a palavra; tecla não é palavra', () => {
    expect(analyzeText(`casa${FE0F} e 101${FE0F}\u{20e3}`)).toEqual({
      words: 3,
      keys: ['casa'],
      laugh: false,
    });
    expect(extractEmojis(`101${FE0F}\u{20e3}`)).toEqual([`1${FE0F}\u{20e3}`]);
  });

  it('e-mail é 1 token e não entra no ranking', () => {
    expect(analyzeText('mande para joao.silva@exemplo.com.br hoje')).toEqual({
      words: 4,
      keys: ['mande', 'hoje'],
      laugh: false,
    });
  });

  it('menção continua sendo menção (sem domínio não é e-mail)', () => {
    expect(analyzeText('valeu @Ana e @5511999990000')).toEqual({ words: 4, keys: ['valeu'], laugh: false });
  });

  it('http, https e www soltos ficam fora do ranking', () => {
    expect(analyzeText('https vc kkk http www')).toEqual({ words: 5, keys: [], laugh: true });
  });

  it('risada com acento e com hífen', () => {
    expect(analyzeText('hahahá')).toEqual({ words: 1, keys: [], laugh: true });
    expect(analyzeText('haha-haha')).toEqual({ words: 1, keys: [], laugh: true });
    expect(analyzeText('kkk-casa').laugh).toBe(false); // nem todas as partes são risada
  });

  it('", RS" é sigla de estado; "rs" e "RS" soltos continuam risada', () => {
    expect(analyzeText('Porto Alegre, RS').laugh).toBe(false);
    expect(analyzeText('Porto Alegre,RS').laugh).toBe(false);
    expect(analyzeText('rs').laugh).toBe(true);
    expect(analyzeText('RS').laugh).toBe(true);
    expect(analyzeText('ok, rs').laugh).toBe(true); // minúsculo depois de vírgula: risada
  });

  it('"café" e "cafe" são chaves diferentes (E4)', () => {
    expect(analyzeText('café cafe').keys).toEqual(['café', 'cafe']);
  });
});

describe('item 13: nomes com qualquer caractere em replyPairs', () => {
  it('nome com U+0000 não é partido', () => {
    const odd = 'Ana\u{0}X';
    const s = stats([raw('Bia', base), raw(odd, base + 60_000)]);
    expect(s.replyPairs).toEqual([{ from: odd, to: 'Bia', count: 1 }]);
  });
});

describe('item 14: eventos com tipo fora do contrato', () => {
  it('tipos herdados do protótipo (toString) são ignorados', () => {
    const events = [
      { ts: base, kind: 'toString', raw: 'x' },
      { ts: base, kind: 'constructor', raw: 'x' },
      { ts: base, kind: 'joined', raw: 'x' },
    ] as unknown as SystemEvent[];
    const s = stats([raw('Ana', base), raw('Bia', base + 60_000), raw('Caio', base + 120_000)], { events });
    expect(s.events).toEqual({ joined: 1, left: 0, added: 0, removed: 0, renamed: 0 });
  });

  it('mensagens de erro de D2 dizem o que fazer', () => {
    expect(() => computeStats(chat([raw('Ana', base)]))).toThrow(
      /pelo menos 2 pessoas.*Exporte uma conversa/,
    );
  });
});

describe('ReDoS: textos patológicos de 64 KB rodam em tempo linear', () => {
  const N = 65_536;
  const cases: [string, string][] = [
    ['a.a.a…', 'a.'.repeat(N / 2)],
    ['pontos', '.'.repeat(N)],
    ['a@a@a…', 'a@'.repeat(N / 2)],
    ['@ + isolador', '@\u{2068}'.repeat(N / 2)],
    ['www.www.…', 'www.'.repeat(N / 4)],
    ['https://…', 'https://'.repeat(N / 8)],
    ['a-a-a…', 'a-'.repeat(N / 2)],
    ['jsjs…', 'js'.repeat(N / 2)],
    ['haha…x', `${'ha'.repeat(N / 2)}x`],
    ['kkk…x', `${'k'.repeat(N)}x`],
    ['emojis', `❤${FE0F}${ZWJ}`.repeat(N / 3)],
  ];
  it.each(cases)('%s', (_label, text) => {
    const t0 = performance.now();
    analyzeText(text);
    isQuestion(`${text}?`);
    extractEmojis(text);
    pairFlags(text);
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it('a mensagem inteira passa pelo motor sem travar', () => {
    const input: ParsedChat = chat([
      raw('Ana', base, { text: 'a.'.repeat(N / 2) }),
      raw('Bia', base + 60_000),
    ]);
    const t0 = performance.now();
    const s = computeStats(input);
    expect(performance.now() - t0).toBeLessThan(1_000);
    expect(checkChatStats(s)).toEqual([]);
  });
});
