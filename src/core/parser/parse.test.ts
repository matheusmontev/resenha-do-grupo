import { describe, expect, it } from 'vitest';
import android12h from '../../../tests/fixtures/android-12h.txt?raw';
import androidMidia from '../../../tests/fixtures/android-com-midia.txt?raw';
import androidGrupo from '../../../tests/fixtures/android-grupo.txt?raw';
import dataMesPrimeiro from '../../../tests/fixtures/data-mes-primeiro.txt?raw';
import duplaAndroid from '../../../tests/fixtures/dupla-android.txt?raw';
import duplaIphone from '../../../tests/fixtures/dupla-iphone.txt?raw';
import inglesAndroid from '../../../tests/fixtures/ingles-android.txt?raw';
import iphone12h from '../../../tests/fixtures/iphone-12h.txt?raw';
import iphoneGrupo from '../../../tests/fixtures/iphone-grupo.txt?raw';
import lixoNoInicio from '../../../tests/fixtures/lixo-no-inicio.txt?raw';
import naoEConversa from '../../../tests/fixtures/nao-e-conversa.txt?raw';
import umaPessoa from '../../../tests/fixtures/uma-pessoa.txt?raw';
import type { ParsedChat } from '../types.ts';
import { PARSE_ERROR_MESSAGES, ParseError } from './errors.ts';
import type { ParseErrorCode } from './errors.ts';
import { parseChat } from './parse.ts';
import { checkParsedChat } from './test-helpers.ts';

const LRM = String.fromCharCode(0x200e);
const NNBSP = String.fromCharCode(0x202f);
const NBSP = String.fromCharCode(0xa0);

function utc(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number {
  return Date.UTC(y, mo - 1, d, h, mi, s);
}

const REORDERED =
  'Algumas mensagens estavam fora de ordem no arquivo; colocamos tudo em ordem de data e hora.';

function parseOk(text: string, sourceName?: string): ParsedChat {
  const chat = parseChat(text, sourceName === undefined ? {} : { sourceName });
  expect(checkParsedChat(chat)).toEqual([]);
  return chat;
}

function expectParseError(fn: () => unknown, code: ParseErrorCode): void {
  let caught: unknown;
  try {
    fn();
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(ParseError);
  expect((caught as ParseError).code).toBe(code);
  expect((caught as ParseError).message).toBe(PARSE_ERROR_MESSAGES[code]);
}

describe('Android, 24 h, ano com 4 dígitos (grupo)', () => {
  const chat = parseOk(androidGrupo, 'Conversa do WhatsApp com Turma do Café.txt');
  const phone = '+55 21 90000-1234';

  it('detecta plataforma, grupo e título pelo nome do arquivo', () => {
    expect(chat.platform).toBe('android');
    expect(chat.isGroup).toBe(true);
    expect(chat.title).toBe('Turma do Café');
    expect(chat.warnings).toEqual([]);
  });

  it('participantes ordenados por mensagens e sem caracteres invisíveis no telefone', () => {
    expect(chat.participants).toEqual(['Ana Lima', 'Bruno', 'Carla 🌻', phone, 'Davi']);
    expect(chat.messages).toHaveLength(14);
  });

  it('timestamps como horário de parede em UTC', () => {
    const first = chat.messages[0];
    expect(first?.ts).toBe(utc(2026, 3, 1, 9, 2));
    expect(first?.text).toBe('Bom dia, turma! ☕');
    expect(new Date(first?.ts ?? 0).getUTCHours()).toBe(9);
  });

  it('une linhas de continuação com \\n', () => {
    const carla = chat.messages.find((m) => m.author === 'Carla 🌻');
    expect(carla?.text).toBe('Oi gente!\nPrimeira linha extra\nSegunda linha extra');
  });

  it('mantém ":" dentro do texto e autor-telefone', () => {
    const msg = chat.messages.find((m) => m.author === phone);
    expect(msg?.text).toBe('Horário: 10:30, local: padaria');
  });

  it('classifica mídia oculta, apagadas, editadas, localização, enquete, contato e visualização única', () => {
    const kinds = chat.messages.map((m) => m.kind);
    expect(kinds).toEqual([
      'text',
      'text',
      'text',
      'text',
      'media_other',
      'deleted',
      'text',
      'location',
      'poll',
      'contact',
      'text',
      'deleted',
      'text',
      'view_once',
    ]);
    const edited = chat.messages.find((m) => m.edited);
    expect(edited?.text).toBe('chego às 10');
    expect(chat.messages.filter((m) => m.edited)).toHaveLength(1);
    const poll = chat.messages.find((m) => m.kind === 'poll');
    expect(poll?.text).toBe('');
  });

  it('mensagem vazia vira texto vazio', () => {
    const empty = chat.messages.filter((m) => m.author === 'Carla 🌻' && m.text === '' && m.kind === 'text');
    expect(empty).toHaveLength(1);
  });

  it('eventos de sistema com tipo, autor e alvo, na ordem do arquivo', () => {
    const summary = chat.events.map((e) => [e.kind, e.actor ?? null, e.target ?? null]);
    expect(summary).toEqual([
      ['encryption_notice', null, null],
      ['created', 'Ana Lima', null],
      ['added', 'Ana Lima', 'Bruno'],
      ['added', 'Ana Lima', 'Carla 🌻'],
      ['added', 'Ana Lima', phone],
      ['renamed', 'Ana Lima', null],
      ['icon_changed', 'Ana Lima', null],
      ['description_changed', 'Ana Lima', null],
      ['joined', 'Davi', null],
      ['left', 'Davi', null],
      ['removed', 'Ana Lima', 'Bruno'],
      ['admin_changed', null, 'Ana Lima'],
      ['security_code_changed', 'Carla 🌻', null],
      ['number_changed', 'Bruno', null],
      ['admin_changed', 'Ana Lima', null],
      ['other', 'Ana Lima', null],
    ]);
    expect(chat.events[1]?.raw).toBe('Ana Lima criou o grupo "Turma do Café"');
  });

  it('sem nome de arquivo, o título vem do último "mudou o nome"', () => {
    expect(parseOk(androidGrupo).title).toBe('Café & Prosa');
  });

  it('CRLF dá o mesmo resultado que LF', () => {
    expect(
      parseOk(androidGrupo.replaceAll('\n', '\r\n'), 'Conversa do WhatsApp com Turma do Café.txt'),
    ).toEqual(chat);
  });

  it('é determinístico', () => {
    expect(parseOk(androidGrupo, 'Conversa do WhatsApp com Turma do Café.txt')).toEqual(chat);
  });
});

describe('Android, 12 h, ano com 2 dígitos', () => {
  const chat = parseOk(android12h);

  it('converte AM/PM, a.m./p.m. e espaços especiais (e reordena: 12:30 AM vem antes, P1)', () => {
    expect(chat.messages.map((m) => m.ts)).toEqual([
      utc(2026, 8, 15, 0, 30),
      utc(2026, 8, 15, 9, 5),
      utc(2026, 8, 15, 12, 0),
      utc(2026, 8, 15, 13, 15),
      utc(2026, 8, 15, 23, 59),
      utc(2026, 8, 16, 7, 0),
    ]);
    expect(chat.messages.at(-1)?.kind).toBe('media_other');
    expect(chat.isGroup).toBe(false);
    expect(chat.participants).toEqual(['Fernanda', 'Gustavo']);
    expect(chat.warnings).toEqual([REORDERED]);
  });
});

describe('Android com mídia anexada', () => {
  const chat = parseOk(androidMidia);

  it('classifica pela extensão e pelo prefixo do arquivo, sem levar a legenda para o texto', () => {
    expect(chat.messages.map((m) => m.kind)).toEqual([
      'image',
      'video',
      'audio',
      'sticker',
      'document',
      'contact',
      'gif',
      'audio',
      'text',
    ]);
    expect(chat.messages[0]?.text).toBe('');
    expect(chat.messages.at(-1)?.text).toBe('que delícia, manda mais');
  });
});

describe('iPhone, 24 h com segundos (grupo)', () => {
  const chat = parseOk(iphoneGrupo, 'WhatsApp Chat - Vôlei de Quinta.zip');

  it('detecta plataforma e título', () => {
    expect(chat.platform).toBe('ios');
    expect(chat.isGroup).toBe(true);
    expect(chat.title).toBe('Vôlei de Quinta');
    expect(chat.warnings).toEqual([]);
  });

  it('não conta o nome do grupo (que assina as linhas de sistema) como participante', () => {
    expect(chat.participants).toEqual(['Joana', 'Kauã', 'Lia']);
  });

  it('lê segundos e une continuações', () => {
    const kaua = chat.messages.find((m) => m.author === 'Kauã');
    expect(kaua?.ts).toBe(utc(2026, 4, 1, 8, 1, 45));
    expect(kaua?.text).toBe('bora!!\npartiu');
  });

  it('classifica mídia omitida por tipo, apagadas, editadas, localização, enquete', () => {
    const kinds = chat.messages.map((m) => [m.author, m.kind]);
    expect(kinds).toEqual([
      ['Joana', 'text'],
      ['Kauã', 'text'],
      ['Lia', 'image'],
      ['Kauã', 'video'],
      ['Joana', 'audio'],
      ['Lia', 'sticker'],
      ['Kauã', 'gif'],
      ['Joana', 'document'],
      ['Lia', 'contact'],
      ['Kauã', 'deleted'],
      ['Joana', 'deleted'],
      ['Lia', 'location'],
      ['Joana', 'poll'],
      ['Kauã', 'text'],
      ['Joana', 'text'],
    ]);
    const edited = chat.messages.filter((m) => m.edited);
    expect(edited.map((m) => m.text)).toEqual(['chego 19h']);
    expect(chat.messages.at(-1)?.text).toBe('até quinta: 19h na quadra');
  });

  it('linhas de sistema (com U+200E) viram eventos, inclusive chamadas e linhas desconhecidas', () => {
    const summary = chat.events.map((e) => [e.kind, e.actor ?? null, e.target ?? null]);
    expect(summary).toEqual([
      ['encryption_notice', null, null],
      ['created', 'Joana', null],
      ['added', 'Joana', 'você'],
      ['added', 'Joana', 'Kauã'],
      ['added', 'Joana', 'Lia'],
      ['other', 'Lia', null],
      ['renamed', 'Joana', null],
      ['icon_changed', 'Joana', null],
      ['left', 'Lia', null],
      ['other', null, null],
    ]);
    expect(chat.events.at(-1)?.raw).toBe('Uma linha de sistema que ainda não conhecemos');
    expect(chat.events.some((e) => e.raw.includes(LRM))).toBe(false);
  });

  it('sem nome de arquivo, o título vem do último nome do grupo', () => {
    expect(parseOk(iphoneGrupo).title).toBe('Vôlei de Quinta 🏐');
  });

  it('CRLF dá o mesmo resultado', () => {
    expect(parseOk(iphoneGrupo.replaceAll('\n', '\r\n'), 'WhatsApp Chat - Vôlei de Quinta.zip')).toEqual(
      chat,
    );
  });
});

describe('iPhone, 12 h sem segundos, ano com 2 dígitos', () => {
  it('converte AM/PM com U+202F', () => {
    const chat = parseOk(iphone12h);
    expect(chat.platform).toBe('ios');
    expect(chat.messages.map((m) => m.ts)).toEqual([
      utc(2026, 9, 20, 0, 1),
      utc(2026, 9, 20, 9, 5),
      utc(2026, 9, 20, 12, 15),
      utc(2026, 9, 20, 23, 30),
    ]);
    expect(chat.messages[0]?.text).toBe('insônia');
    expect(chat.warnings).toEqual([REORDERED]);
  });
});

describe('conversa a dois', () => {
  it('Android: isGroup false e aviso de criptografia como evento', () => {
    const chat = parseOk(duplaAndroid, 'Conversa do WhatsApp com Paula.txt');
    expect(chat.isGroup).toBe(false);
    expect(chat.participants).toEqual(['Otávio', 'Paula']);
    expect(chat.title).toBe('Paula');
    expect(chat.events.map((e) => e.kind)).toEqual(['encryption_notice']);
  });

  it('iPhone: aviso atribuído à pessoa não vira mensagem; chamada vira evento', () => {
    const chat = parseOk(duplaIphone);
    expect(chat.isGroup).toBe(false);
    expect(chat.messages).toHaveLength(2);
    expect(chat.events.map((e) => e.kind)).toEqual(['encryption_notice', 'other']);
    expect(chat.events[1]?.actor).toBe('Otávio');
    expect(chat.title).toBeUndefined();
  });

  it('dupla com evento de grupo é grupo (D2)', () => {
    const text = duplaAndroid + '02/02/2026 08:00 - Otávio mudou a descrição do grupo\n';
    expect(parseOk(text).isGroup).toBe(true);
  });
});

describe('erros', () => {
  it('texto vazio ou só espaços → empty', () => {
    expectParseError(() => parseChat(''), 'empty');
    expectParseError(() => parseChat('  \n\r\n\t '), 'empty');
    expectParseError(() => parseChat(`${LRM}\n`), 'empty');
  });

  it('nada reconhecido → unsupported_format', () => {
    expectParseError(() => parseChat(naoEConversa), 'unsupported_format');
  });

  it('maior parte do arquivo não reconhecida → unsupported_format', () => {
    const junk = Array.from({ length: 10 }, (_, i) => `linha ${i}`).join('\n');
    expectParseError(
      () => parseChat(`${junk}\n01/01/2026 10:00 - Ana: oi\n01/01/2026 10:01 - Bia: oi`),
      'unsupported_format',
    );
  });

  it('marcadores em inglês → unsupported_language', () => {
    expectParseError(() => parseChat(inglesAndroid), 'unsupported_language');
  });

  it('data com mês > 12 (mm/dd) → unsupported_language', () => {
    expectParseError(() => parseChat(dataMesPrimeiro), 'unsupported_language');
  });

  it('menos de 2 autores → too_few_participants', () => {
    expectParseError(() => parseChat(umaPessoa), 'too_few_participants');
    expectParseError(
      () => parseChat('01/01/2026 10:00 - Ana saiu\n01/01/2026 10:00 - Bia saiu'),
      'too_few_participants',
    );
  });

  it('mensagens em pt-BR prontas para mostrar', () => {
    expect(new ParseError('unsupported_language').message).toMatch(
      /^Por enquanto só entendemos exportações em português/,
    );
    expect(new ParseError('empty').name).toBe('ParseError');
    expect(new ParseError('empty')).toBeInstanceOf(Error);
  });
});

describe('avisos não fatais', () => {
  it('conta linhas antes da 1ª mensagem; linha depois de evento vai para o raw do evento (item 9)', () => {
    const chat = parseOk(lixoNoInicio);
    expect(chat.warnings).toEqual(['Ignoramos 2 linhas do começo do arquivo que não pareciam mensagem.']);
    expect(chat.messages.map((m) => m.text)).toEqual(['oi', 'olá', 'tchau']);
    expect(chat.events[0]?.raw.split('\n')).toEqual(['Vitor saiu', 'linha perdida depois de um evento']);
  });
});

describe('casos de borda', () => {
  const base = '01/01/2026 10:00 - Ana: oi\n01/01/2026 10:01 - Bia: oi\n';

  it('BOM no começo e caracteres invisíveis no autor', () => {
    const text = `${String.fromCharCode(0xfeff)}01/01/2026 10:00 - ${LRM}Ana${String.fromCharCode(0x2069)}: oi\n01/01/2026 10:01 - Bia${NBSP}Souza: oi`;
    expect(parseOk(text).participants).toEqual(['Ana', 'Bia Souza']);
  });

  it('linha em branco no meio da mensagem é mantida; linhas em branco no fim são ignoradas', () => {
    const chat = parseOk(`01/01/2026 10:00 - Ana: a\n\nb\n01/01/2026 10:01 - Bia: c\n\n\n`);
    expect(chat.messages.map((m) => m.text)).toEqual(['a\n\nb', 'c']);
  });

  it('data impossível vira continuação (não cabeçalho)', () => {
    const chat = parseOk(`${base}31/02/2026 10:00 - Ana: não existe`);
    expect(chat.messages.at(-1)?.text).toBe('oi\n31/02/2026 10:00 - Ana: não existe');
  });

  it('hora inválida vira continuação', () => {
    const chat = parseOk(`${base}01/01/2026 25:00 - Ana: hora errada\n01/01/2026 13:00 PM - Ana: 13 PM`);
    expect(chat.messages).toHaveLength(2);
  });

  it('29/02 só em ano bissexto', () => {
    expect(parseOk(`29/02/2028 10:00 - Ana: bissexto\n29/02/2028 10:01 - Bia: sim`).messages).toHaveLength(2);
    const chat = parseOk(`${base}29/02/2027 10:00 - Ana: não`);
    expect(chat.messages).toHaveLength(2);
  });

  it('cabeçalho de iPhone dentro de conversa Android é texto', () => {
    const chat = parseOk(`${base}[01/01/2026, 10:02:00] Ana: colado`);
    expect(chat.messages.at(-1)?.text).toBe('oi\n[01/01/2026, 10:02:00] Ana: colado');
  });

  it('nome com aspas em linha sem ":" é sistema; nome normal com ":" no texto é mensagem', () => {
    const chat = parseOk(`${base}01/01/2026 10:02 - Ana mudou o nome do grupo de "A: B" para "C: D"`);
    expect(chat.events.map((e) => e.kind)).toEqual(['renamed']);
    expect(chat.title).toBe('C: D');
    expect(chat.isGroup).toBe(true);
  });

  it('linha de sistema desconhecida sem autor vira evento other', () => {
    const chat = parseOk(`${base}01/01/2026 10:02 - Algo misterioso aconteceu`);
    expect(chat.events).toEqual([
      { ts: utc(2026, 1, 1, 10, 2), kind: 'other', raw: 'Algo misterioso aconteceu' },
    ]);
  });

  it('desempate de participantes por nome (pt-BR)', () => {
    const chat = parseOk(
      '01/01/2026 10:00 - Érica: a\n01/01/2026 10:01 - Eduardo: b\n01/01/2026 10:02 - Zeca: c',
    );
    expect(chat.participants).toEqual(['Eduardo', 'Érica', 'Zeca']);
    expect(chat.isGroup).toBe(true);
  });

  it('espaços especiais no horário do Android', () => {
    const chat = parseOk(`01/01/26 3:00${NNBSP}PM - Ana: a\n01/01/26 3:01${NBSP}PM - Bia: b`);
    expect(chat.messages.map((m) => new Date(m.ts).getUTCHours())).toEqual([15, 15]);
  });

  it('um marcador em inglês no meio de uma exportação em português não recusa a conversa', () => {
    const chat = parseOk(
      `${base}01/01/2026 10:02 - Ana: <Mídia oculta>\n01/01/2026 10:03 - Bia: <Media omitted>`,
    );
    expect(chat.messages).toHaveLength(4);
  });

  it('mensagem editada com marcador sozinho na última linha', () => {
    const chat = parseOk(
      `01/01/2026 10:00 - Ana: linha 1\nlinha 2 <Mensagem editada>\n01/01/2026 10:01 - Bia: b`,
    );
    expect(chat.messages[0]).toMatchObject({ text: 'linha 1\nlinha 2', edited: true });
  });

  it('separador com travessão (–) no Android', () => {
    const chat = parseOk('01/01/2026 10:00 – Ana: a\n01/01/2026 10:01 – Bia: b');
    expect(chat.participants).toEqual(['Ana', 'Bia']);
  });

  it('data com vírgula no Android', () => {
    const chat = parseOk('01/01/2026, 10:00 - Ana: a\n01/01/2026, 10:01 - Bia: b');
    expect(chat.messages[1]?.ts).toBe(utc(2026, 1, 1, 10, 1));
  });
});

describe('progresso', () => {
  it('vai de 0 a 1, crescente, no máximo ~100 chamadas', () => {
    const lines: string[] = [];
    for (let i = 0; i < 5000; i++) lines.push(`01/01/2026 10:00 - ${i % 2 === 0 ? 'Ana' : 'Bia'}: msg ${i}`);
    const calls: number[] = [];
    parseChat(lines.join('\n'), { onProgress: (f) => calls.push(f) });
    expect(calls[0]).toBe(0);
    expect(calls.at(-1)).toBe(1);
    expect(calls.length).toBeLessThanOrEqual(102);
    expect(calls.length).toBeGreaterThan(10);
    for (let i = 1; i < calls.length; i++) expect(calls[i]).toBeGreaterThanOrEqual(calls[i - 1] ?? 0);
  });

  it('arquivo pequeno também termina em 1', () => {
    const calls: number[] = [];
    parseChat('01/01/2026 10:00 - Ana: a\n01/01/2026 10:01 - Bia: b', { onProgress: (f) => calls.push(f) });
    expect(calls[0]).toBe(0);
    expect(calls.at(-1)).toBe(1);
    expect(calls.length).toBeLessThanOrEqual(102);
  });
});

describe('linhas de sistema com ":" no Android', () => {
  it('"mudou a descrição do grupo para: …" é sistema, não mensagem de um autor estranho', () => {
    const chat = parseChat(
      '01/01/2026 10:00 - Ana: oi\n01/01/2026 10:01 - Bia: oi\n01/01/2026 10:02 - Ana mudou a descrição do grupo para: regras: sem spam',
    );
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.events.map((e) => [e.kind, e.actor])).toEqual([['description_changed', 'Ana']]);
  });

  it('verbo de sistema no CORPO da mensagem continua sendo mensagem', () => {
    const chat = parseOk(
      '01/01/2026 10:00 - Ana: Bia adicionou Caio e mudou o nome\n01/01/2026 10:01 - Bia: oi',
    );
    expect(chat.messages[0]).toMatchObject({ author: 'Ana', text: 'Bia adicionou Caio e mudou o nome' });
    expect(chat.events).toEqual([]);
  });

  it('nome que já é frase de sistema ("Zé que saiu") vira evento, salvo participante frequente (P6)', () => {
    expectParseError(
      () => parseChat('01/01/2026 10:00 - Zé que saiu: oi\n01/01/2026 10:01 - Bia: oi'),
      'too_few_participants',
    );
    const lines: string[] = [];
    for (let i = 0; i < 20; i++) {
      const who = i % 2 === 0 ? 'Zé que saiu' : 'Bia';
      lines.push(`01/01/2026 10:${String(i).padStart(2, '0')} - ${who}: oi ${i}`);
    }
    expect(parseOk(lines.join('\n')).participants).toEqual(['Bia', 'Zé que saiu']);
  });
});

// ---------------------------------------------------------------------------
// Ciclo 2 de revisão: um bloco por item da consolidação, com o lado válido e o inválido.
// ---------------------------------------------------------------------------

const A = (hhmm: string, rest: string): string => `01/01/2026 ${hhmm} - ${rest}`;
const I = (hhmmss: string, rest: string, lineLrm = false): string =>
  `${lineLrm ? LRM : ''}[01/01/2026, ${hhmmss}] ${rest}`;
const join = (...xs: string[]): string => xs.join('\n');

describe('ciclo 2 · item 2: linhas de sistema do Android com ":"', () => {
  it.each([
    ['Ana fixou uma mensagem: Reunião às 15h', 'other', 'Ana'],
    ['Ana ativou as mensagens temporárias: 24 horas', 'other', 'Ana'],
    ['Ana trocou o número de telefone: toque para ver', 'number_changed', 'Ana'],
    ['Ana promoveu Bia a admin: parabéns', 'admin_changed', 'Ana'],
    [
      'As mensagens e chamadas são protegidas com a criptografia de ponta a ponta. Saiba mais: https://exemplo.invalid',
      'encryption_notice',
      undefined,
    ],
  ])('%s → evento %s', (line, kind, actor) => {
    const chat = parseOk(join(A('10:00', 'Ana: Oi'), A('10:01', 'Bia: Oi'), A('10:02', line)));
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.isGroup).toBe(kind === 'admin_changed');
    expect(chat.events).toHaveLength(1);
    expect(chat.events[0]).toMatchObject({ kind, raw: line });
    expect(chat.events[0]?.actor).toBe(actor);
  });

  it('mensagem normal com verbo de sistema no corpo continua mensagem', () => {
    const chat = parseOk(
      join(A('10:00', 'Ana: fixou uma mensagem lá no grupo'), A('10:01', 'Bia: Saiba mais: ok')),
    );
    expect(chat.messages.map((m) => m.text)).toEqual(['fixou uma mensagem lá no grupo', 'Saiba mais: ok']);
  });
});

describe('ciclo 2 · item 3: nomes com aspas e com ": "', () => {
  it('contato com aspas no nome é participante', () => {
    const chat = parseOk(
      join(
        A('10:00', 'Ana: oi'),
        A('10:01', 'João "Zé": e aí pessoal'),
        A('10:02', 'João "Zé": vamos sair?'),
      ),
    );
    expect(chat.participants).toEqual(['João "Zé"', 'Ana']);
    expect(chat.events).toEqual([]);
  });

  it('linha de sistema com aspas e ":" continua evento', () => {
    const chat = parseOk(
      join(
        A('10:00', 'Ana: oi'),
        A('10:01', 'Bia: oi'),
        A('10:02', 'Ana mudou o nome do grupo de "A: B" para "C: D"'),
      ),
    );
    expect(chat.events.map((e) => e.kind)).toEqual(['renamed']);
    expect(chat.title).toBe('C: D');
  });

  it('nome com ": " citado num evento é usado para separar o autor', () => {
    const chat = parseOk(
      join(
        A('10:00', 'Ana adicionou Equipe: Vendas'),
        A('10:01', 'Equipe: Vendas: bom dia'),
        A('10:02', 'Ana: oi'),
      ),
    );
    expect(chat.participants).toEqual(['Ana', 'Equipe: Vendas']);
    expect(chat.messages[0]).toMatchObject({ author: 'Equipe: Vendas', text: 'bom dia' });
  });

  it('sem evidência no arquivo, "Ana: Design: x" fica como autor "Ana" (limitação do formato, P6)', () => {
    const chat = parseOk(join(A('10:00', 'Ana: Design: Bom dia'), A('10:01', 'Bia: Olá')));
    expect(chat.messages[0]).toMatchObject({ author: 'Ana', text: 'Design: Bom dia' });
  });
});

describe('ciclo 2 · item 4: sinais de sistema no iPhone', () => {
  const RLE = String.fromCharCode(0x202a);
  const PDF = String.fromCharCode(0x202c);

  it('telefone com U+202A/U+202C no corpo é mensagem, mesmo de quem assinou o aviso de criptografia', () => {
    const chat = parseOk(
      join(
        I(
          '22:00:00',
          `Paula: ${LRM}As mensagens e as ligações são protegidas com a criptografia de ponta a ponta.`,
        ),
        I('22:01:00', 'Otávio: passa o numero dele'),
        I('22:02:00', `Paula: ${RLE}+55 21 90000-1234${PDF}`),
        I('22:03:00', 'Otávio: valeu'),
      ),
    );
    expect(chat.participants).toEqual(['Otávio', 'Paula']);
    expect(chat.messages[1]?.text).toBe('+55 21 90000-1234');
  });

  it('pessoa com o mesmo nome do grupo: mensagem real (sem U+200E antes do "[") continua mensagem', () => {
    const chat = parseOk(
      join(
        I('10:00:00', `Ana: ${LRM}Ana criou o grupo "Ana"`, true),
        I('10:00:01', `Ana: ${LRM}Olá`),
        I('10:00:02', 'Bia: Oi'),
      ),
    );
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.events.map((e) => e.kind)).toEqual(['created']);
  });

  it('aviso desconhecido com U+200E assinado pelo título do arquivo → evento', () => {
    const chat = parseOk(
      join(
        I('08:00:00', `Meu Grupo: ${LRM}Ana fez algo novo que o parser não conhece`, true),
        I('08:00:01', 'Ana: oi'),
        I('08:00:02', 'Bia: oi'),
      ),
      'WhatsApp Chat - Meu Grupo.zip',
    );
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.events).toEqual([
      { ts: utc(2026, 1, 1, 8, 0, 0), kind: 'other', raw: 'Ana fez algo novo que o parser não conhece' },
    ]);
  });

  it('sem título no arquivo nem modelo de aviso, a linha marcada é fala (limitação P6)', () => {
    const chat = parseOk(
      join(
        I('08:00:00', `Meu Grupo: ${LRM}Ana fez algo novo que o parser não conhece`, true),
        I('08:00:01', 'Ana: oi'),
        I('08:00:02', 'Bia: oi'),
      ),
    );
    expect(chat.participants).toContain('Meu Grupo');
  });

  it('linha desconhecida com U+200E de quem também fala normalmente continua mensagem (P8)', () => {
    const chat = parseOk(
      join(
        I('08:00:00', `Carla: ${LRM}Mensagem de voz de visualização única`, true),
        I('08:00:01', 'Carla: oi'),
        I('08:00:02', 'Ana: oi'),
        I('08:00:03', 'Bia: oi'),
      ),
    );
    expect(chat.participants).toContain('Carla');
    expect(chat.messages).toHaveLength(4);
  });
});

describe('ciclo 2 · item 6: marcador de edição no fim da mensagem inteira', () => {
  it('marcador na 1ª linha de mensagem com continuação é texto, não edição', () => {
    const chat = parseOk(
      join(A('10:00', 'Ana: <Mensagem editada>'), 'foi isso que apareceu aqui', A('10:01', 'Bia: ah')),
    );
    expect(chat.messages[0]).toMatchObject({
      text: '<Mensagem editada>\nfoi isso que apareceu aqui',
      edited: false,
    });
  });

  it('marcador no meio, com continuação depois, não marca edição', () => {
    const chat = parseOk(
      join(
        A('10:00', 'Ana: A documentação mostra <Mensagem editada>'),
        'na última linha da mensagem.',
        A('10:01', 'Bia: ok'),
      ),
    );
    expect(chat.messages[0]?.edited).toBe(false);
  });

  it.each(['<Mensagem editada.>', '<Esta mensagem foi editada.>', '<Esta mensagem foi editada>'])(
    'variante %s no fim é removida',
    (marker) => {
      const chat = parseOk(join(A('10:00', `Ana: linha 1`), `linha 2 ${marker}`, A('10:01', 'Bia: ok')));
      expect(chat.messages[0]).toMatchObject({ text: 'linha 1\nlinha 2', edited: true });
    },
  );
});

describe('ciclo 2 · item 7 e P4: idioma só com evidência forte', () => {
  const pt = (n: number): string[] =>
    Array.from({ length: n }, (_, i) =>
      A(`10:${String(i % 60).padStart(2, '0')}`, `${i % 2 ? 'Ana' : 'Bia'}: oi ${i}`),
    );

  it('citação em inglês no meio do texto não recusa', () => {
    const chat = parseOk(
      join(
        A('09:00', 'Ana: Exemplo do aviso Messages and calls are end-to-end encrypted'),
        A('09:01', 'Bia: Entendi'),
      ),
    );
    expect(chat.messages).toHaveLength(2);
  });

  it('1 marcador em inglês digitado numa conversa curta em português não recusa', () => {
    expect(parseOk(join(A('09:00', 'Ana: <Media omitted>'), A('09:01', 'Bia: oi'))).messages).toHaveLength(2);
  });

  it('2 marcadores em inglês sem maioria (P7) não recusa', () => {
    const lines = [
      ...pt(150),
      A('11:00', 'Ana: <Media omitted>'),
      A('11:01', 'Bia: This message was deleted'),
      A('11:02', 'Ana: <Mídia oculta>'),
      A('11:03', 'Bia: Mensagem apagada'),
    ];
    expect(parseOk(join(...lines)).messages).toHaveLength(154);
  });

  it('exportação em inglês com anexos e eventos (datas ≤ 12) é recusada', () => {
    expectParseError(
      () =>
        parseChat(
          join(
            A('10:00', 'Alice added Bob'),
            A('10:01', 'Alice: IMG-20260101-WA0001.jpg (file attached)'),
            A('10:02', 'Bob: <Media omitted>'),
            A('10:03', 'Bob left'),
            A('10:04', 'Alice: hi'),
          ),
        ),
      'unsupported_language',
    );
  });

  it('continuação com data mm/dd (válida ou não) não recusa a conversa', () => {
    const chat = parseOk(
      join(
        A('09:00', 'Ana: Agenda do evento nos EUA:'),
        '03/15/2026 10:00 - Keynote',
        '01/13/26 99:99 - lembrete',
        A('09:01', 'Bia: beleza!'),
      ),
    );
    expect(chat.messages[0]?.text).toBe(
      'Agenda do evento nos EUA:\n03/15/2026 10:00 - Keynote\n01/13/26 99:99 - lembrete',
    );
  });

  it('mm/dd com cabeçalhos que só existem em dd/mm (dia > 12) não recusa', () => {
    const chat = parseOk(
      join(
        '13/01/2026 10:00 - Ana: oi',
        '01/13/2026 10:00 - texto',
        '01/14/2026 10:00 - texto',
        '14/01/2026 10:01 - Bia: oi',
      ),
    );
    expect(chat.messages).toHaveLength(2);
  });
});

describe('ciclo 2 · item 8: plataforma só por cabeçalho válido', () => {
  it('linha [99/99/2026, 99:99] no topo não trava a plataforma em iPhone', () => {
    const chat = parseOk(
      join(
        '[99/99/2026, 99:99] nota qualquer no topo',
        A('10:00', 'Ana: a'),
        A('10:01', 'Bia: b'),
        A('10:02', 'Ana: c'),
      ),
    );
    expect(chat.platform).toBe('android');
    expect(chat.warnings).toEqual(['Ignoramos 1 linha do começo do arquivo que não parecia mensagem.']);
  });
});

describe('ciclo 2 · item 9: descrição multilinha', () => {
  it('linhas depois do evento vão para o raw, sem aviso e sem recusar', () => {
    const chat = parseOk(
      join(
        A('10:00', 'Ana: oi'),
        A('10:01', 'Bia: oi'),
        A('10:02', 'Ana mudou a descrição do grupo para: Regras:'),
        '1. sem spam',
        '2. sem política',
        '3. bom humor',
        '4. respeito',
      ),
    );
    expect(chat.warnings).toEqual([]);
    expect(chat.events[0]?.kind).toBe('description_changed');
    expect(chat.events[0]?.raw.split('\n')).toHaveLength(5);
  });
});

describe('ciclo 2 · item 14 e P1: ordem cronológica', () => {
  it('mensagens e eventos fora de ordem são reordenados (estável) com aviso', () => {
    const chat = parseOk(
      join(
        A('14:05', 'Ana criou o grupo "X"'),
        A('14:05', 'Ana: Oi'),
        A('13:05', 'Bia: Olá'),
        A('13:05', 'Ana mudou a foto do grupo'),
        A('14:05', 'Bia: segunda às 14:05'),
      ),
    );
    expect(chat.messages.map((m) => m.text)).toEqual(['Olá', 'Oi', 'segunda às 14:05']);
    expect(chat.events.map((e) => e.kind)).toEqual(['icon_changed', 'created']);
    expect(chat.warnings).toEqual([REORDERED]);
  });

  it('timestamps iguais mantêm a ordem do arquivo e não geram aviso', () => {
    const chat = parseOk(join(A('10:00', 'Bia: 1'), A('10:00', 'Ana: 2'), A('10:00', 'Bia: 3')));
    expect(chat.messages.map((m) => m.text)).toEqual(['1', '2', '3']);
    expect(chat.warnings).toEqual([]);
  });
});

describe('ciclo 2 · item 18: linha "em branco" com invisíveis', () => {
  it('espaço + U+200E no começo não gera aviso', () => {
    const chat = parseOk(join(` ${LRM}`, `${LRM} `, A('10:00', 'Ana: a'), A('10:01', 'Bia: b')));
    expect(chat.warnings).toEqual([]);
  });
});

describe('ciclo 2 · item 19: grupo do iPhone com só um evento desconhecido', () => {
  it('nome do arquivo identifica quem assina a linha como o grupo', () => {
    const chat = parseOk(
      join(
        I('08:00:00', `Meu Grupo: ${LRM}Algo novo aconteceu`, true),
        I('08:00:01', 'Ana: oi'),
        I('08:00:02', 'Bia: oi'),
      ),
      'WhatsApp Chat - Meu Grupo.zip',
    );
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.events.map((e) => e.kind)).toEqual(['other']);
  });
});

describe('ciclo 2 · item 20: invisíveis no autor', () => {
  it.each([0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, 0xfeff])(
    'U+%s some do nome',
    (code) => {
      const ch = String.fromCharCode(code);
      const chat = parseOk(join(A('10:00', `${ch}Ana${ch}: a`), A('10:01', 'Bia: b'), A('10:02', 'Ana: c')));
      expect(chat.participants).toEqual(['Ana', 'Bia']);
    },
  );

  it('<Mídia omitida> (Android) → media_other', () => {
    const chat = parseOk(join(A('10:00', 'Ana: <Mídia omitida>'), A('10:01', 'Bia: b')));
    expect(chat.messages[0]?.kind).toBe('media_other');
  });
});

describe('ciclo 2 · P6: limitações aceitas (comportamento documentado)', () => {
  it('continuação idêntica a um cabeçalho com "Nome:" vira mensagem nova (ambiguidade do formato)', () => {
    const chat = parseOk(join(A('10:00', 'Ana: Agenda:'), A('10:01', 'Caio: Oi'), A('10:02', 'Bia: ok')));
    expect(chat.participants).toContain('Caio');
  });

  it('autor "~ Ana" (contato não salvo no iPhone) fica como está', () => {
    const chat = parseOk(join(I('10:00:00', '~ Ana: oi'), I('10:00:01', 'Bia: oi')));
    expect(chat.participants).toEqual(['~ Ana', 'Bia']);
  });

  it('onProgress que lança exceção propaga o erro', () => {
    expect(() =>
      parseChat(join(A('10:00', 'Ana: a'), A('10:01', 'Bia: b')), {
        onProgress: () => {
          throw new Error('falha da UI');
        },
      }),
    ).toThrow('falha da UI');
  });
});

// ---------------------------------------------------------------------------
// Ciclo 3 de revisão: cada item com o caso inválido e o caso válido vizinho.
// ---------------------------------------------------------------------------

describe('ciclo 3 · item 1 (P7): mm/dd só por maioria', () => {
  it('duas datas americanas válidas coladas numa mensagem em pt continuam texto', () => {
    const chat = parseOk(
      join(
        A('09:00', 'Ana: Agenda dos EUA:'),
        '03/15/2026 10:00 - Keynote',
        '03/16/2026 11:00 - Painel',
        A('09:01', 'Bia: Valeu'),
      ),
    );
    expect(chat.messages[0]?.text).toBe(
      'Agenda dos EUA:\n03/15/2026 10:00 - Keynote\n03/16/2026 11:00 - Painel',
    );
  });

  it('empate (2 linhas mm/dd e 2 cabeçalhos dd/mm) não recusa', () => {
    const chat = parseOk(
      join(A('09:00', 'Ana: a'), '03/15/2026 10:00 - x', '03/16/2026 10:00 - y', A('09:01', 'Bia: b')),
    );
    expect(chat.messages).toHaveLength(2);
  });

  it('exportação mm/dd (maioria das linhas só válida em mm/dd) é recusada', () => {
    expectParseError(
      () =>
        parseChat(
          join(
            '01/02/2026 10:00 - Alice: hi',
            '01/13/2026 10:00 - Bob: hey',
            '01/14/2026 10:00 - Alice: ok',
            '01/15/2026 10:00 - Bob: bye',
          ),
        ),
      'unsupported_language',
    );
  });
});

describe('ciclo 3 · item 2 (P7): marcadores em inglês sobre a mensagem inteira e por maioria', () => {
  it('marcador em inglês seguido de texto em pt é texto e não recusa', () => {
    const chat = parseOk(
      join(
        A('09:00', 'Ana: <Media omitted>'),
        'Era o exemplo do manual',
        A('09:01', 'Bia: This message was deleted'),
        'Era o segundo exemplo',
      ),
    );
    expect(chat.messages.map((m) => m.kind)).toEqual(['text', 'text']);
    expect(chat.messages[1]?.text).toBe('This message was deleted\nEra o segundo exemplo');
  });

  it('2 marcadores em inglês e 1 em pt (maioria) recusa', () => {
    expectParseError(
      () =>
        parseChat(
          join(
            A('09:00', 'Ana: <Media omitted>'),
            A('09:01', 'Bia: <Media omitted>'),
            A('09:02', 'Ana: <Mídia oculta>'),
          ),
        ),
      'unsupported_language',
    );
  });

  it('enquete em inglês conta mesmo com as opções nas linhas seguintes', () => {
    expectParseError(
      () =>
        parseChat(
          join(
            A('09:00', 'Ana: POLL:'),
            'Pizza?',
            'OPTION: sim',
            A('09:01', 'Bia: POLL:'),
            'Praia?',
            A('09:02', 'Ana: hi'),
          ),
        ),
      'unsupported_language',
    );
  });

  it('2 marcadores em inglês contra 2 em pt (sem maioria) não recusa', () => {
    const chat = parseOk(
      join(
        A('09:00', 'Ana: <Media omitted>'),
        A('09:01', 'Bia: <Media omitted>'),
        A('09:02', 'Ana: <Mídia oculta>'),
        A('09:03', 'Bia: Mensagem apagada'),
      ),
    );
    expect(chat.messages).toHaveLength(4);
  });
});

describe('ciclo 3 · item 3 (P8): aviso desconhecido do iPhone e nome igual ao do grupo', () => {
  it('fala marcada de quem tem o nome do grupo e é citada em evento continua mensagem', () => {
    const chat = parseOk(
      join(
        I('10:00:00', `Ana: ${LRM}Ana criou o grupo "Ana"`, true),
        I('10:00:01', `Ana: ${LRM}Olá`, true),
        I('10:00:02', 'Bia: Oi'),
      ),
    );
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.messages[0]).toMatchObject({ author: 'Ana', text: 'Olá' });
  });

  it('"Você chegou cedo!" marcado, de pessoa citada em evento, continua mensagem', () => {
    const chat = parseOk(
      join(
        I('10:00:00', `Grupo: ${LRM}Bia adicionou Ana`, true),
        I('10:00:01', `Ana: ${LRM}Você chegou cedo!`, true),
        I('10:00:02', 'Bia: Oi'),
      ),
    );
    expect(chat.participants).toEqual(['Ana', 'Bia']);
  });

  it.each([undefined, 'WhatsApp Chat - Meu Grupo.zip'])(
    'aviso desconhecido com U+200E do grupo vira evento, e o grupo não é participante (arquivo: %s)',
    (sourceName) => {
      const chat = parseOk(
        join(
          I('10:00:00', `Meu Grupo: ${LRM}Armazenamento de mídia deste grupo foi atualizado`, true),
          I('10:00:01', 'Ana: oi'),
          I('10:00:02', 'Bia: oi'),
        ),
        sourceName,
      );
      expect(chat.participants).toEqual(['Ana', 'Bia']);
      expect(chat.events).toEqual([
        {
          ts: utc(2026, 1, 1, 10, 0, 0),
          kind: 'other',
          raw: 'Armazenamento de mídia deste grupo foi atualizado',
        },
      ]);
    },
  );

  it('linha sem U+200E de quem tem o nome do título é mensagem normal', () => {
    const chat = parseOk(
      join(I('10:00:00', 'Meu Grupo: oi gente'), I('10:00:01', 'Ana: oi'), I('10:00:02', 'Bia: oi')),
      'WhatsApp Chat - Meu Grupo.zip',
    );
    expect(chat.participants).toContain('Meu Grupo');
  });
});

describe('ciclo 3 · item 4 (P9): nomes com ": " nas duas plataformas', () => {
  it('Android: "Ana promoveu Equipe: Vendas a admin" é evento, sem autor falso', () => {
    const chat = parseOk(
      join(A('10:00', 'Ana: oi'), A('10:01', 'Bia: oi'), A('10:02', 'Ana promoveu Equipe: Vendas a admin')),
    );
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.events).toEqual([
      expect.objectContaining({ kind: 'admin_changed', actor: 'Ana', target: 'Equipe: Vendas' }),
    ]);
  });

  it('Android: nome com ": " conhecido separa a fala e reconhece "Equipe: Vendas saiu"', () => {
    const chat = parseOk(
      join(
        A('10:00', 'Ana adicionou Equipe: Vendas'),
        A('10:01', 'Equipe: Vendas: bom dia'),
        A('10:02', 'Ana: oi'),
        A('10:03', 'Equipe: Vendas saiu'),
      ),
    );
    expect(chat.participants).toEqual(['Ana', 'Equipe: Vendas']);
    expect(chat.events.map((e) => [e.kind, e.actor ?? e.target])).toEqual([
      ['added', 'Ana'],
      ['left', 'Equipe: Vendas'],
    ]);
  });

  it('iPhone: nome com ": " vindo de evento do grupo separa a fala', () => {
    const chat = parseOk(
      join(
        I('10:00:00', `Grupo: ${LRM}Ana adicionou Equipe: Vendas`, true),
        I('10:00:01', 'Equipe: Vendas: Oi'),
        I('10:00:02', 'Ana: Oi'),
      ),
    );
    expect(chat.messages[0]).toMatchObject({ author: 'Equipe: Vendas', text: 'Oi' });
  });

  it('mensagem com verbo de sistema no corpo, de autor comum, continua mensagem', () => {
    const chat = parseOk(
      join(A('10:00', 'Ana: promoveu Bia a admin'), A('10:01', 'Bia: Equipe: Vendas saiu')),
    );
    expect(chat.messages.map((m) => [m.author, m.text])).toEqual([
      ['Ana', 'promoveu Bia a admin'],
      ['Bia', 'Equipe: Vendas saiu'],
    ]);
  });
});

describe('ciclo 3 · item 5: marcadores autônomos sobre a mensagem reunida', () => {
  it.each([
    ['Mensagem apagada', 'foi a frase que apareceu aqui'],
    ['<Mídia oculta>', 'foi o que o app mostrou'],
    ['imagem ocultada', 'era assim no iPhone'],
  ])('"%s" seguido de texto é texto e preserva tudo', (marker, next) => {
    const chat = parseOk(join(A('10:00', `Ana: ${marker}`), next, A('10:01', 'Bia: Entendi')));
    expect(chat.messages[0]).toMatchObject({ kind: 'text', text: `${marker}\n${next}` });
  });

  it('marcador sozinho continua marcador', () => {
    const chat = parseOk(join(A('10:00', 'Ana: Mensagem apagada'), A('10:01', 'Bia: <Mídia oculta>')));
    expect(chat.messages.map((m) => m.kind)).toEqual(['deleted', 'media_other']);
  });

  it('anexo com legenda e enquete com opções mantêm o tipo', () => {
    const chat = parseOk(
      join(
        A('10:00', 'Ana: IMG-20260101-WA0001.jpg (arquivo anexado)'),
        'legenda da foto',
        A('10:01', 'Bia: ENQUETE:'),
        'Pizza ou sushi?',
        'OPÇÃO: Pizza (1 voto)',
      ),
    );
    expect(chat.messages.map((m) => [m.kind, m.text])).toEqual([
      ['image', ''],
      ['poll', ''],
    ]);
  });
});

describe('ciclo 3 · item 10: nome só com invisíveis', () => {
  const RLM = String.fromCharCode(0x200f);

  it('Android: nome só com U+200F vira "Contato sem nome"', () => {
    const chat = parseOk(join(A('10:00', `${RLM}: oi`), A('10:01', 'Bia: oi'), A('10:02', `${RLM}: tudo?`)));
    expect(chat.participants).toEqual(['Contato sem nome', 'Bia']);
  });

  it('iPhone: nome só com U+200F vira "Contato sem nome"', () => {
    const chat = parseOk(join(I('10:00:00', `${RLM}: oi`), I('10:00:01', 'Bia: oi')));
    expect(chat.participants).toEqual(['Bia', 'Contato sem nome']);
  });

  it('dois contatos diferentes sem nome viram "Contato sem nome" e "Contato sem nome 2", na ordem do arquivo', () => {
    const RLE = String.fromCharCode(0x202a);
    const PDF = String.fromCharCode(0x202c);
    const chat = parseOk(
      join(
        A('10:00', `${RLM}: a`),
        A('10:01', `Ana: b`),
        A('10:02', `x ${RLE}${PDF}: c`.slice(2)),
        A('10:03', `${RLM}: d`),
      ),
    );
    expect(chat.messages.map((m) => m.author)).toEqual([
      'Contato sem nome',
      'Ana',
      'Contato sem nome 2',
      'Contato sem nome',
    ]);
  });

  it('nome com letras e invisíveis nas pontas só perde os invisíveis', () => {
    const chat = parseOk(join(A('10:00', `${RLM}Ana${RLM}: a`), A('10:01', 'Bia: b')));
    expect(chat.participants).toEqual(['Ana', 'Bia']);
  });
});

// ---------------------------------------------------------------------------
// Verificação do ciclo 3 (Codex): reproduções exatas e casos vizinhos.
// ---------------------------------------------------------------------------

describe('verificação do ciclo 3 · 1: datas mm/dd citadas sem estrutura de mensagem', () => {
  it('três anotações "03/1x/2026 hh:mm - texto" dentro de uma mensagem dd/mm continuam texto', () => {
    const chat = parseOk(
      join(
        '15/03/2026 09:00 - Ana: Agenda dos EUA:',
        '03/15/2026 10:00 - Keynote',
        '03/16/2026 11:00 - Painel',
        '03/17/2026 12:00 - Workshop',
        '15/03/2026 09:01 - Bia: Valeu',
      ),
    );
    expect(chat.messages[0]?.text.split('\n')).toHaveLength(4);
  });

  it('exportação mm/dd com "Nome: …" continua recusada', () => {
    expectParseError(
      () =>
        parseChat(
          join(
            '01/02/2026 10:00 - Alice: hi',
            '01/13/2026 10:00 - Bob: hey',
            '01/14/2026 10:00 - Alice left',
            '01/15/2026 10:00 - Bob: bye',
          ),
        ),
      'unsupported_language',
    );
  });
});

describe('verificação do ciclo 3 · 2: fala marcada com U+200E no iPhone', () => {
  const RLM = String.fromCharCode(0x200f);

  it('Ana: ‎Olá | Bia: Oi (só conteúdo marcado) → dupla', () => {
    const chat = parseOk(join(I('10:00:00', `Ana: ${LRM}Olá`), I('10:00:01', 'Bia: Oi')));
    expect(chat.participants).toEqual(['Ana', 'Bia']);
  });

  it('‎[…] Ana: Você chegou cedo! | Bia: Oi → dupla', () => {
    const chat = parseOk(join(I('10:00:00', 'Ana: Você chegou cedo!', true), I('10:00:01', 'Bia: Oi')));
    expect(chat.participants).toEqual(['Ana', 'Bia']);
  });

  it('"Bia criou o grupo \\"Ana\\"" antes da fala marcada de Ana não apaga a fala', () => {
    const chat = parseOk(
      join(
        I('10:00:00', `Ana: ${LRM}Bia criou o grupo "Ana"`, true),
        I('10:00:01', `Ana: ${LRM}Olá`, true),
        I('10:00:02', 'Bia: Oi'),
      ),
    );
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.events.map((e) => e.kind)).toEqual(['created']);
  });

  it('fala marcada de autora só com U+200F → "Contato sem nome"', () => {
    const chat = parseOk(join(I('10:00:00', `${RLM}: ${LRM}Olá`, true), I('10:00:01', 'Bia: Oi')));
    expect(chat.participants).toEqual(['Bia', 'Contato sem nome']);
  });

  it('aviso que cita "deste grupo" com U+200E continua evento (vizinho)', () => {
    const chat = parseOk(
      join(
        I('10:00:00', `Grupo X: ${LRM}As mensagens deste grupo agora ficam salvas por 90 dias`, true),
        I('10:00:01', 'Ana: oi'),
        I('10:00:02', 'Bia: oi'),
      ),
    );
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.events.map((e) => e.kind)).toEqual(['other']);
  });
});

describe('verificação do ciclo 3 · 3: evento repetido com nome com ":"', () => {
  it('dez "Ana promoveu Equipe: Vendas a admin" → dez eventos, sem autor fictício', () => {
    const promos = Array.from({ length: 10 }, (_, k) =>
      A(`10:${String(k + 2).padStart(2, '0')}`, 'Ana promoveu Equipe: Vendas a admin'),
    );
    const chat = parseOk(join(A('10:00', 'Ana: oi'), A('10:01', 'Bia: oi'), ...promos));
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.events).toHaveLength(10);
    expect(new Set(chat.events.map((e) => `${e.kind}|${e.actor}|${e.target}`))).toEqual(
      new Set(['admin_changed|Ana|Equipe: Vendas']),
    );
  });
});

describe('verificação do ciclo 3 · 4: nome com ":" e U+200F no autor', () => {
  it('‏Equipe: Vendas: Oi → autor "Equipe: Vendas"', () => {
    const RLM = String.fromCharCode(0x200f);
    const chat = parseOk(
      join(
        A('10:00', 'Ana adicionou Equipe: Vendas'),
        A('10:01', `${RLM}Equipe: Vendas: Oi`),
        A('10:02', 'Ana: Olá'),
      ),
    );
    expect(chat.messages[0]).toMatchObject({ author: 'Equipe: Vendas', text: 'Oi' });
    expect(chat.participants).toEqual(['Ana', 'Equipe: Vendas']);
  });

  it('nomes com o mesmo começo: só o nome inteiro conhecido separa o autor', () => {
    const chat = parseOk(
      join(
        A('10:00', 'Ana adicionou Equipe: Comercial 1'),
        A('10:01', 'Ana adicionou Equipe: Comercial 2'),
        A('10:02', 'Equipe: Comercial 2: oi'),
        A('10:03', 'Equipe: Comercial Aviso do dia: reunião'),
        A('10:04', 'Ana: ok'),
      ),
    );
    expect(chat.messages.map((m) => [m.author, m.text])).toEqual([
      ['Equipe: Comercial 2', 'oi'],
      ['Equipe', 'Comercial Aviso do dia: reunião'],
      ['Ana', 'ok'],
    ]);
  });
});

describe('verificação do ciclo 3 · 8: "Contato sem nome" não colide com contato literal', () => {
  it('‏: Oi | Contato sem nome: Olá → dois participantes distintos', () => {
    const RLM = String.fromCharCode(0x200f);
    const chat = parseOk(join(A('10:00', `${RLM}: Oi`), A('10:01', 'Contato sem nome: Olá')));
    expect(chat.messages.map((m) => m.author)).toEqual(['Contato sem nome 2', 'Contato sem nome']);
  });

  it('sem contato literal, o rótulo continua "Contato sem nome"', () => {
    const RLM = String.fromCharCode(0x200f);
    const chat = parseOk(join(A('10:00', `${RLM}: Oi`), A('10:01', 'Bia: Olá')));
    expect(chat.participants).toEqual(['Bia', 'Contato sem nome']);
  });
});

describe('ciclo 4 (orquestrador): casos vizinhos da rechecagem final', () => {
  const RLM = String.fromCharCode(0x200f);

  it('iPhone: fala de pessoa com U+200E que cita "deste grupo" continua fala (dupla não é recusada)', () => {
    const chat = parseOk(
      join(
        I('10:00:00', `Ana: ${LRM}A foto deste grupo ficou ótima`, true),
        I('10:00:01', 'Bia: Ficou mesmo'),
      ),
    );
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.messages.map((m) => m.author)).toEqual(['Ana', 'Bia']);
    expect(chat.events).toEqual([]);
  });

  it('vizinho: aviso "deste grupo" assinado pelo nome do grupo (sem título no arquivo) continua evento', () => {
    const chat = parseOk(
      join(
        I('10:00:00', `Meu Grupo: ${LRM}Armazenamento de mídia deste grupo foi atualizado`, true),
        I('10:00:01', 'Ana: oi'),
        I('10:00:02', 'Bia: oi'),
      ),
    );
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.events.map((e) => e.kind)).toEqual(['other']);
  });

  it('contato sem nome como ator de evento nunca expõe o marcador interno', () => {
    const chat = parseOk(
      join(
        I('10:00:00', `${RLM}: ${LRM}Chamada de voz perdida`, true),
        I('10:00:01', `${RLM}: oi`),
        I('10:00:02', 'Bia: oi'),
      ),
    );
    const text = JSON.stringify(chat);
    expect(text).not.toContain('sem-nome:');
    expect(text).not.toContain('\u0000');
    for (const ev of chat.events) if (ev.actor !== undefined) expect(ev.actor).toBe('Contato sem nome');
  });

  it('26 U+200F dentro de "Equipe: Vendas" não truncam o autor', () => {
    const name = `Equipe: ${RLM.repeat(26)}Vendas`;
    const chat = parseOk(
      join(
        A('09:00', 'Ana adicionou Equipe: Vendas'),
        A('10:00', `${name}: Oi`),
        A('10:01', 'Ana: oi'),
        A('10:02', 'Bia: oi'),
      ),
    );
    expect(chat.participants).toContain('Equipe: Vendas');
    expect(chat.participants).not.toContain('Equipe');
    expect(chat.messages.find((m) => m.author === 'Equipe: Vendas')?.text).toBe('Oi');
  });
});
