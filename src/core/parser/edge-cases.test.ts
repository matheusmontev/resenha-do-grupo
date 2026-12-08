import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import duplaAndroid from '../../../tests/fixtures/dupla-android.txt?raw';
import type { ParsedChat } from '../types.ts';
import { PARSE_ERROR_MESSAGES, ParseError } from './errors.ts';
import type { ParseErrorCode } from './errors.ts';
import { parseChat } from './parse.ts';
import { readExport } from './read.ts';
import type { ExportFile } from './read.ts';
import { checkParsedChat } from './test-helpers.ts';

/*
 * Testes extras do testador (PR #2). Só conversas sintéticas, montadas aqui.
 */

const LRM = String.fromCharCode(0x200e);
const NNBSP = String.fromCharCode(0x202f);
const LRE = String.fromCharCode(0x202a);
const PDF = String.fromCharCode(0x202c);
const FSI = String.fromCharCode(0x2068);
const PDI = String.fromCharCode(0x2069);

function utc(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number {
  return Date.UTC(y, mo - 1, d, h, mi, s);
}

function parseOk(text: string): ParsedChat {
  const chat = parseChat(text);
  expect(checkParsedChat(chat)).toEqual([]);
  return chat;
}

function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
}

function expectParseError(fn: () => unknown, code: ParseErrorCode): void {
  const err = catchError(fn);
  expect(err).toBeInstanceOf(ParseError);
  expect((err as ParseError).code).toBe(code);
  expect((err as ParseError).message).toBe(PARSE_ERROR_MESSAGES[code]);
}

async function expectReadError(file: ExportFile, code: ParseErrorCode): Promise<void> {
  const err = await readExport(file).then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ParseError);
  expect((err as ParseError).code).toBe(code);
  expect((err as ParseError).message).toBe(PARSE_ERROR_MESSAGES[code]);
}

function named(parts: BlobPart[], name?: string): ExportFile {
  const blob: ExportFile = new Blob(parts);
  if (name !== undefined) Object.defineProperty(blob, 'name', { value: name });
  return blob;
}

async function zipBytes(files: Record<string, string | Uint8Array>, deflate = false): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) zip.file(path, content);
  return zip.generateAsync({ type: 'uint8array', compression: deflate ? 'DEFLATE' : 'STORE' });
}

const BASE = '01/01/2026 10:00 - Ana: oi\n01/01/2026 10:01 - Bia: oi\n';

/** Conversa Android longa e só com texto (nenhum marcador de mídia/sistema em português). */
function longTextChat(n: number): string {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    // Ciclo 2 (P1): horários crescentes (até 1.440 mensagens), para não disparar o aviso de reordenação.
    const hh = String(Math.floor(i / 60) % 24).padStart(2, '0');
    const mm = String(i % 60).padStart(2, '0');
    out.push(`01/01/2026 ${hh}:${mm} - ${i % 2 === 0 ? 'Ana' : 'Bia'}: mensagem número ${i}`);
  }
  return out.join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
describe('formato e calendário', () => {
  it('12:30 AM → 00:30 e 12:30 PM → 12:30 (Android e iPhone)', () => {
    const android = parseOk(`01/01/26 12:30${NNBSP}AM - Ana: a\n01/01/26 12:30${NNBSP}PM - Bia: b`);
    expect(android.messages.map((m) => m.ts)).toEqual([utc(2026, 1, 1, 0, 30), utc(2026, 1, 1, 12, 30)]);
    const ios = parseOk(`[01/01/26, 12:30:15${NNBSP}AM] Ana: a\n[01/01/26, 12:30:15${NNBSP}PM] Bia: b`);
    expect(ios.messages.map((m) => m.ts)).toEqual([utc(2026, 1, 1, 0, 30, 15), utc(2026, 1, 1, 12, 30, 15)]);
  });

  it('meia-noite: 00:00 (24 h) e 12:00 AM (12 h) caem no mesmo dia, às 0 h', () => {
    const chat = parseOk(`07/12/2026 00:00 - Ana: a\n07/12/26 12:00 AM - Bia: b`);
    expect(chat.messages.map((m) => m.ts)).toEqual([utc(2026, 12, 7), utc(2026, 12, 7)]);
  });

  it('00:30 AM (hora 0 em 12 h) não é cabeçalho', () => {
    const chat = parseOk(`${BASE}01/01/26 0:30 AM - Ana: zero`);
    expect(chat.messages).toHaveLength(2);
    expect(chat.messages.at(-1)?.text).toBe('oi\n01/01/26 0:30 AM - Ana: zero');
  });

  it('virada de ano mantém a ordem e o ano novo', () => {
    const chat = parseOk('31/12/2026 23:59 - Ana: feliz ano novo!\n01/01/2027 00:00 - Bia: feliz 2027!');
    expect(chat.messages.map((m) => new Date(m.ts).getUTCFullYear())).toEqual([2026, 2027]);
    expect(chat.messages[1]!.ts - chat.messages[0]!.ts).toBe(60_000);
  });

  it('virada de ano no iPhone com ano de 2 dígitos', () => {
    const chat = parseOk('[31/12/26, 23:59:59] Ana: a\n[01/01/27, 00:00:00] Bia: b');
    expect(chat.messages.map((m) => m.ts)).toEqual([utc(2026, 12, 31, 23, 59, 59), utc(2027, 1, 1)]);
  });

  it('29/02: 2028 e 2000 (bissextos) aceitos; 2027 e 2100 (não bissextos) viram continuação', () => {
    expect(parseOk('29/02/2028 10:00 - Ana: a\n29/02/2028 10:01 - Bia: b').messages[0]?.ts).toBe(
      utc(2028, 2, 29, 10),
    );
    expect(parseOk('29/02/00 10:00 - Ana: a\n29/02/00 10:01 - Bia: b').messages[0]?.ts).toBe(
      utc(2000, 2, 29, 10),
    );
    expect(parseOk(`${BASE}29/02/2027 10:00 - Ana: x`).messages).toHaveLength(2);
    expect(parseOk(`${BASE}29/02/2100 10:00 - Ana: x`).messages).toHaveLength(2);
  });

  it('ano com 2 dígitos vira 20xx (Android e iPhone)', () => {
    expect(parseOk('05/06/09 10:00 - Ana: a\n05/06/09 10:01 - Bia: b').messages[0]?.ts).toBe(
      utc(2009, 6, 5, 10),
    );
    expect(parseOk('[05/06/26 10:00] Ana: a\n[05/06/26 10:01] Bia: b').messages[1]?.ts).toBe(
      utc(2026, 6, 5, 10, 1),
    );
  });

  it('dia/mês com 1 dígito', () => {
    const chat = parseOk('1/2/2026 9:05 - Ana: a\n1/2/2026 9:06 - Bia: b');
    expect(chat.messages[0]?.ts).toBe(utc(2026, 2, 1, 9, 5));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('autor e corpo da mensagem', () => {
  it('texto que começa com data (sem hora) é texto, na 1ª linha e na continuação', () => {
    const chat = parseOk(
      '01/01/2026 10:00 - Ana: 25/12/2026 é feriado\n15/11/2026 também\n01/01/2026 10:01 - Bia: ok',
    );
    expect(chat.messages[0]?.text).toBe('25/12/2026 é feriado\n15/11/2026 também');
    expect(chat.messages).toHaveLength(2);
  });

  it('texto que começa com data e hora na 1ª linha continua sendo mensagem da pessoa', () => {
    const chat = parseOk('01/01/2026 10:00 - Ana: 02/01/2026 10:00 - dentista\n01/01/2026 10:01 - Bia: ok');
    expect(chat.messages[0]).toMatchObject({ author: 'Ana', text: '02/01/2026 10:00 - dentista' });
  });

  it('"adicionou"/"saiu"/"mudou" escritos por uma pessoa são mensagem (Android e iPhone)', () => {
    const android = parseOk(
      '01/01/2026 10:00 - Ana: Davi saiu do grupo kkk\n' +
        '01/01/2026 10:01 - Bia: Ana adicionou Caio\n' +
        '01/01/2026 10:02 - Ana: Bia mudou o nome do grupo para "X"\n' +
        '01/01/2026 10:03 - Bia: eu saiu',
    );
    expect(android.messages).toHaveLength(4);
    expect(android.events).toEqual([]);
    expect(android.isGroup).toBe(false);

    const ios = parseOk(
      '[01/01/2026, 10:00:00] Ana: Davi saiu\n[01/01/2026, 10:00:01] Bia: Ana adicionou Caio',
    );
    expect(ios.messages).toHaveLength(2);
    expect(ios.events).toEqual([]);
  });

  it('autor com ":" no nome (sem espaço depois) fica inteiro', () => {
    const chat = parseOk('01/01/2026 10:00 - Ana:Lima: oi\n01/01/2026 10:01 - Bia: oi');
    expect(chat.participants).toEqual(['Ana:Lima', 'Bia']);
    expect(chat.messages[0]?.text).toBe('oi');
  });

  it('autor-telefone com invisíveis (U+202A/U+202C, U+2068/U+2069, U+200E) vira um autor só', () => {
    const phone = '+55 11 90000-0000';
    const chat = parseOk(
      `01/01/2026 10:00 - ${LRE}${phone}${PDF}: a\n` +
        `01/01/2026 10:01 - ${FSI}${phone}${PDI}: b\n` +
        `01/01/2026 10:02 - ${LRM}${phone}: c\n` +
        '01/01/2026 10:03 - Bia: d',
    );
    expect(chat.participants).toEqual([phone, 'Bia']);
  });

  it('autor com espaços repetidos é normalizado (garantia "espaços internos únicos")', () => {
    const chat = parseOk(
      '01/01/2026 10:00 - Ana  Lima: a\n01/01/2026 10:01 - Ana Lima: b\n01/01/2026 10:02 - Bia: c',
    );
    expect(chat.participants).toEqual(['Ana Lima', 'Bia']);
  });

  it('iPhone: pessoa com o mesmo nome do grupo continua participante', () => {
    // Grupo "Lia" com uma participante "Lia": o nome do grupo assina as linhas de sistema.
    const chat = parseOk(
      `[01/01/2026, 10:00:00] Lia: ${LRM}Joana criou o grupo “Lia”\n` +
        '[01/01/2026, 10:00:01] Joana: oi Lia\n' +
        '[01/01/2026, 10:00:02] Lia: oi Joana\n' +
        `[01/01/2026, 10:00:03] Lia: ${LRM}imagem ocultada\n`,
    );
    expect(chat.participants).toEqual(['Lia', 'Joana']);
    expect(chat.events.map((e) => e.kind)).toEqual(['created']);
    expect(chat.isGroup).toBe(true);
  });

  it('linha de continuação vazia no fim da mensagem é aparada; no meio é mantida', () => {
    const chat = parseOk(
      '01/01/2026 10:00 - Ana: a\n\n01/01/2026 10:01 - Bia: b\n\nc\n   \n01/01/2026 10:02 - Ana: d',
    );
    expect(chat.messages.map((m) => m.text)).toEqual(['a', 'b\n\nc', 'd']);
  });

  it('linhas vazias depois de evento não geram aviso', () => {
    const chat = parseOk(`${BASE}01/01/2026 10:02 - Ana saiu\n\n\n01/01/2026 10:03 - Bia: tchau`);
    expect(chat.warnings).toEqual([]);
  });

  it('arquivo só com eventos de sistema → too_few_participants (Android e iPhone)', () => {
    expectParseError(
      () =>
        parseChat(
          '01/01/2026 10:00 - Ana criou o grupo "X"\n01/01/2026 10:01 - Ana adicionou Bia\n01/01/2026 10:02 - Bia saiu',
        ),
      'too_few_participants',
    );
    expectParseError(
      () =>
        parseChat(
          `[01/01/2026, 10:00:00] X: ${LRM}Ana criou o grupo “X”\n` +
            `[01/01/2026, 10:00:01] X: ${LRM}Ana adicionou Bia\n` +
            `[01/01/2026, 10:00:02] X: ${LRM}Linha desconhecida`,
        ),
      'too_few_participants',
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('erros e avisos', () => {
  it('1 marcador em inglês numa conversa longa em português (só texto) não pode recusar', () => {
    const text = `${longTextChat(200)}\n01/01/2026 11:00 - Ana: <Media omitted>`;
    const chat = parseOk(text);
    expect(chat.messages).toHaveLength(201);
  });

  it('pessoa que digita "This message was deleted" numa conversa em português', () => {
    const chat = parseOk(`${longTextChat(50)}\n01/01/2026 11:00 - Bia: This message was deleted`);
    expect(chat.messages.at(-1)?.text).toBe('This message was deleted');
  });

  it('conversa curta só com mídia (Android e iPhone) é aceita', () => {
    const android = parseOk('01/01/2026 10:00 - Ana: <Mídia oculta>\n01/01/2026 10:01 - Bia: <Mídia oculta>');
    expect(android.messages.map((m) => m.kind)).toEqual(['media_other', 'media_other']);
    const ios = parseOk(
      `[01/01/2026, 10:00:00] Ana: ${LRM}imagem ocultada\n[01/01/2026, 10:00:01] Bia: ${LRM}áudio ocultado`,
    );
    expect(ios.messages.map((m) => m.kind)).toEqual(['image', 'audio']);
  });

  it('warnings: contagem exata no singular, plural e com milhar (1.200)', () => {
    const junk = Array.from({ length: 1200 }, (_, i) => `lixo ${i}`).join('\n');
    const chat = parseOk(`${junk}\n${longTextChat(1300)}`);
    expect(chat.warnings).toEqual(['Ignoramos 1.200 linhas do começo do arquivo que não pareciam mensagem.']);

    const one = parseOk(`cabeçalho\n${BASE}`);
    expect(one.warnings).toEqual(['Ignoramos 1 linha do começo do arquivo que não parecia mensagem.']);

    const stray = parseOk(
      `${BASE}01/01/2026 10:02 - Ana saiu\nsolta 1\nsolta 2\n01/01/2026 10:03 - Bia entrou\nsolta 3\n01/01/2026 10:04 - Bia: fim`,
    );
    // Ciclo 2 (item 9): linhas depois de um evento são continuação do evento (vão para o `raw`), sem aviso.
    expect(stray.warnings).toEqual([]);
    expect(stray.events.map((e) => e.raw.split('\n'))).toEqual([
      ['Ana saiu', 'solta 1', 'solta 2'],
      ['Bia entrou', 'solta 3'],
    ]);
  });

  it('cada ParseError.code do parser tem a mensagem certa', () => {
    expectParseError(() => parseChat(''), 'empty');
    expectParseError(() => parseChat('isto não é conversa'), 'unsupported_format');
    expectParseError(
      () => parseChat('12/25/2026 10:00 - Ana: a\n12/25/2026 10:01 - Bia: b'),
      'unsupported_language',
    );
    expectParseError(
      () => parseChat('01/01/2026 10:00 - Ana: <Media omitted>\n01/01/2026 10:01 - Bia: <Media omitted>'),
      'unsupported_language',
    );
    expectParseError(
      () => parseChat('01/01/2026 10:00 - Ana: a\n01/01/2026 10:01 - Ana: b'),
      'too_few_participants',
    );
  });

  it('mensagens de erro: todas presentes, distintas e em pt-BR', () => {
    const codes = Object.keys(PARSE_ERROR_MESSAGES) as ParseErrorCode[];
    expect(codes.sort()).toEqual(
      [
        'empty',
        'too_large',
        'invalid_zip',
        'too_few_participants',
        'unsupported_format',
        'unsupported_language',
        'zip_without_txt',
      ].sort(),
    );
    const msgs = codes.map((c) => PARSE_ERROR_MESSAGES[c]);
    expect(new Set(msgs).size).toBe(msgs.length);
    for (const m of msgs) expect(m).toMatch(/^[A-ZÀ-Ú].{20,}[.]$/);
    for (const c of codes) {
      const e = new ParseError(c);
      expect(e.code).toBe(c);
      expect(e.message).toBe(PARSE_ERROR_MESSAGES[c]);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('zip', () => {
  const CHAT = '01/01/2026 10:00 - Ana: oi\n01/01/2026 10:01 - Bia: olá\n';

  it('dois .txt com nome do WhatsApp: _chat.txt (iPhone) ganha do nome Android, mesmo menor', async () => {
    const bytes = await zipBytes({
      'Conversa do WhatsApp com Ana.txt': CHAT + CHAT,
      '_chat.txt': CHAT,
    });
    expect((await readExport(named([bytes.slice().buffer], 'x.zip'))).text).toBe(CHAT);
  });

  it('dois .txt sem nome conhecido: o maior ganha, independente da ordem no zip', async () => {
    for (const order of [
      { 'a.txt': 'curto', 'b.txt': CHAT },
      { 'b.txt': CHAT, 'a.txt': 'curto' },
    ]) {
      const bytes = await zipBytes(order);
      expect((await readExport(named([bytes.slice().buffer]))).text).toBe(CHAT);
    }
  });

  it('__MACOSX/_chat.txt (maior) não ganha da conversa de verdade', async () => {
    const bytes = await zipBytes({
      '__MACOSX/_chat.txt': 'metadado '.repeat(500),
      '._Conversa do WhatsApp com Ana.txt': 'metadado '.repeat(500),
      'Conversa do WhatsApp com Ana.txt': CHAT,
    });
    expect((await readExport(named([bytes.slice().buffer]))).text).toBe(CHAT);
  });

  it('.TXT em maiúsculas é aceito', async () => {
    const bytes = await zipBytes({ 'CONVERSA.TXT': CHAT });
    expect((await readExport(named([bytes.slice().buffer]))).text).toBe(CHAT);
  });

  it('zip vazio → zip_without_txt (com a mensagem certa)', async () => {
    const bytes = await zipBytes({});
    expect([bytes[0], bytes[1], bytes[2], bytes[3]]).toEqual([0x50, 0x4b, 0x05, 0x06]);
    await expectReadError(named([bytes.slice().buffer], 'vazio.zip'), 'zip_without_txt');
  });

  it('zip com .txt só de espaços → empty', async () => {
    const bytes = await zipBytes({ '_chat.txt': '   \n\n  ' });
    await expectReadError(named([bytes.slice().buffer]), 'empty');
  });

  it('zip truncado em vários pontos → sempre invalid_zip (nunca outro erro, nunca sucesso)', async () => {
    const big = CHAT.repeat(200);
    const bytes = await zipBytes({ '_chat.txt': big }, true);
    const cuts = [4, 10, 30, Math.floor(bytes.length / 3), bytes.length - 22, bytes.length - 1];
    for (const cut of cuts) {
      await expectReadError(named([bytes.slice(0, cut).buffer], 'quebrado.zip'), 'invalid_zip');
    }
  });

  it('zip com dados comprimidos corrompidos → invalid_zip', async () => {
    const big = 'mensagem bem comprida e repetida '.repeat(400);
    const bytes = (await zipBytes({ '_chat.txt': big }, true)).slice();
    // Corrompe o meio dos dados comprimidos (depois do cabeçalho local de 30 + nome de 9 bytes).
    for (let i = 45; i < 60; i++) bytes[i] = 0xff;
    await expectReadError(named([bytes.buffer], 'corrompido.zip'), 'invalid_zip');
  });

  it('erros de leitura têm a mensagem certa (empty, invalid_zip)', async () => {
    await expectReadError(named([], 'vazio.txt'), 'empty');
    await expectReadError(named(['PK\x03\x04 lixo'], 'falso.zip'), 'invalid_zip');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('progresso', () => {
  function progressCalls(n: number): number[] {
    const calls: number[] = [];
    parseChat(longTextChat(n), { onProgress: (f) => calls.push(f) });
    return calls;
  }

  it.each([2, 3, 99, 100, 101, 150, 199, 200, 201, 1000, 9_999, 10_001, 54_321])(
    '%i linhas: começa em 0, termina em 1, monotônico, dentro de [0,1], ≤ 102 chamadas',
    (n) => {
      const calls = progressCalls(n);
      expect(calls[0]).toBe(0);
      expect(calls.at(-1)).toBe(1);
      expect(calls.length).toBeLessThanOrEqual(102);
      for (let i = 1; i < calls.length; i++) expect(calls[i]!).toBeGreaterThan(calls[i - 1]!);
      for (const c of calls) {
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1);
      }
    },
  );

  it('com linhas em branco no fim, ainda termina em 1', () => {
    const calls: number[] = [];
    parseChat(`${BASE}\n\n\n\n`, { onProgress: (f) => calls.push(f) });
    expect(calls.at(-1)).toBe(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('checkParsedChat pega cada garantia quebrada', () => {
  const good = (): ParsedChat => structuredClone(parseChat(duplaAndroid));

  it('ponto de partida está limpo', () => {
    expect(checkParsedChat(good())).toEqual([]);
  });

  const corruptions: Array<[string, (c: ParsedChat) => void]> = [
    ['ts NaN em mensagem', (c) => void (c.messages[0]!.ts = Number.NaN)],
    ['ts Infinity em evento', (c) => void (c.events[0]!.ts = Number.POSITIVE_INFINITY)],
    ['autor com espaço na ponta', (c) => void (c.messages[0]!.author = ` ${c.messages[0]!.author}`)],
    ['autor com U+200E', (c) => void (c.messages[0]!.author = `${LRM}${c.messages[0]!.author}`)],
    ['mídia com texto', (c) => Object.assign(c.messages[0]!, { kind: 'image', text: 'legenda' })],
    ['marcador <Mensagem editada> no texto', (c) => void (c.messages[0]!.text = 'oi <Mensagem editada>')],
    ['participante repetido', (c) => void c.participants.push(c.participants[0]!)],
    ['só 1 participante', (c) => void c.participants.pop()],
    ['ordem invertida', (c) => c.participants.reverse()],
    // Os próximos são garantias prometidas na descrição do PR que o helper NÃO confere hoje:
    [
      'autor com espaços internos duplos',
      (c) => {
        const old = c.messages[0]!.author;
        for (const m of c.messages) if (m.author === old) m.author = old.replace(/^(\S+)/, '$1  x');
        c.participants = c.participants.map((p) => (p === old ? old.replace(/^(\S+)/, '$1  x') : p));
      },
    ],
    ['participante que não é autor (mesmo tamanho)', (c) => void (c.participants[1] = 'Fantasma')],
    ['isGroup true numa dupla sem evento de grupo', (c) => void (c.isGroup = true)],
    [
      'marcador <Mensagem editada.> (com ponto) no texto',
      (c) => void (c.messages[0]!.text = 'oi <Mensagem editada.>'),
    ],
    [
      'marcador do iPhone com ponto no texto',
      (c) => void (c.messages[0]!.text = 'oi <Esta mensagem foi editada.>'),
    ],
    ['actor de evento com U+200E', (c) => void (c.events[0]!.actor = `${LRM}Ana`)],
    ['raw de evento com U+200E', (c) => void (c.events[0]!.raw = `${LRM}${c.events[0]!.raw}`)],
  ];

  it.each(corruptions)('%s', (_name, corrupt) => {
    const chat = good();
    corrupt(chat);
    expect(checkParsedChat(chat)).not.toEqual([]);
  });
});
