import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { ParseError } from './errors.ts';
import type { ParseErrorCode } from './errors.ts';
import { parseChat } from './parse.ts';
import { READ_CHUNK_BYTES, crc32, decodeText, readAllBytes, readExport } from './read.ts';
import type { ExportFile } from './read.ts';

const CHAT = '01/01/2026 10:00 - Ana: oi\n01/01/2026 10:01 - Bia: olá\n';
const BOM = String.fromCharCode(0xfeff);

function named(parts: BlobPart[], name?: string): ExportFile {
  const blob: ExportFile = new Blob(parts);
  if (name !== undefined) Object.defineProperty(blob, 'name', { value: name });
  return blob;
}

async function zipBlob(files: Record<string, string | Uint8Array>, name = 'export.zip'): Promise<ExportFile> {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) zip.file(path, content);
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return named([bytes.slice().buffer], name);
}

async function expectReadError(file: ExportFile, code: ParseErrorCode): Promise<void> {
  const err = await readExport(file).then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ParseError);
  expect((err as ParseError).code).toBe(code);
}

describe('readExport: .txt', () => {
  it('lê UTF-8 e devolve o nome do arquivo', async () => {
    const file = new File([CHAT], 'Conversa do WhatsApp com Ana.txt');
    await expect(readExport(file)).resolves.toMatchObject({
      text: CHAT,
      sourceName: 'Conversa do WhatsApp com Ana.txt',
    });
  });

  it('remove o BOM de UTF-8', async () => {
    const { text } = await readExport(named([BOM + CHAT], 'x.txt'));
    expect(text).toBe(CHAT);
  });

  it('Blob sem nome → sourceName vazio', async () => {
    await expect(readExport(named([CHAT]))).resolves.toMatchObject({
      text: CHAT,
      sourceName: '',
      encoding: 'utf-8',
      warnings: [],
    });
  });

  it('arquivo vazio ou só com espaços → empty', async () => {
    await expectReadError(named([], 'vazio.txt'), 'empty');
    await expectReadError(named(['  \n '], 'espacos.txt'), 'empty');
  });

  it('UTF-16 com BOM', async () => {
    const units = new Uint16Array(CHAT.length + 1);
    units[0] = 0xfeff;
    for (let i = 0; i < CHAT.length; i++) units[i + 1] = CHAT.charCodeAt(i);
    const { text } = await readExport(named([units.buffer], 'utf16.txt'));
    expect(text).toBe(CHAT);
  });
});

describe('readExport: .zip', () => {
  it('detecta zip pela assinatura mesmo com extensão .txt', async () => {
    const file = await zipBlob({ '_chat.txt': CHAT }, 'disfarcado.txt');
    await expect(readExport(file)).resolves.toMatchObject({ text: CHAT, sourceName: 'disfarcado.txt' });
  });

  it('iPhone: prefere _chat.txt entre vários arquivos', async () => {
    const file = await zipBlob(
      {
        'notas.txt': 'um texto qualquer bem maior do que a conversa '.repeat(10),
        '_chat.txt': CHAT,
        '00000012-PHOTO-2026-01-01-10-00-00.jpg': new Uint8Array([1, 2, 3]),
      },
      'WhatsApp Chat - Ana.zip',
    );
    const { text, sourceName } = await readExport(file);
    expect(text).toBe(CHAT);
    expect(parseChat(text, { sourceName }).title).toBe('Ana');
  });

  it('zip renomeado (sem extensão, fora do padrão): o título vem do .txt de dentro', async () => {
    const file = await zipBlob(
      {
        'Conversa do WhatsApp com Grupo Exemplo 🎉.txt': CHAT,
        'IMG-20260101-WA0001.jpg': new Uint8Array([1]),
      },
      'exportacao renomeada ',
    );
    const { text, sourceName } = await readExport(file);
    expect(sourceName).toBe('Conversa do WhatsApp com Grupo Exemplo 🎉.txt');
    expect(parseChat(text, { sourceName }).title).toBe('Grupo Exemplo 🎉');
  });

  it('zip com nome no padrão: o nome do .zip continua valendo', async () => {
    const file = await zipBlob({ 'Conversa do WhatsApp com Outro.txt': CHAT }, 'WhatsApp Chat - Ana.zip');
    expect((await readExport(file)).sourceName).toBe('WhatsApp Chat - Ana.zip');
  });

  it('zip renomeado com _chat.txt (iPhone): mantém o nome do .zip', async () => {
    const file = await zipBlob({ '_chat.txt': CHAT }, 'qualquer.zip');
    expect((await readExport(file)).sourceName).toBe('qualquer.zip');
  });

  it('Android: prefere "Conversa do WhatsApp com …" e ignora metadados do macOS', async () => {
    const file = await zipBlob({
      '__MACOSX/._Conversa do WhatsApp com Ana.txt': 'lixo',
      'outra coisa.txt': 'outra coisa bem maior '.repeat(20),
      'Conversa do WhatsApp com Ana.txt': BOM + CHAT,
      'IMG-20260101-WA0001.jpg': new Uint8Array([9]),
    });
    expect((await readExport(file)).text).toBe(CHAT);
  });

  it('sem nome conhecido, escolhe o maior .txt (também dentro de pasta)', async () => {
    const file = await zipBlob({ 'pasta/a.txt': 'curto', 'pasta/b.txt': CHAT });
    expect((await readExport(file)).text).toBe(CHAT);
  });

  it('zip sem .txt → zip_without_txt', async () => {
    await expectReadError(await zipBlob({ 'foto.jpg': new Uint8Array([1]) }), 'zip_without_txt');
    await expectReadError(await zipBlob({}), 'zip_without_txt');
    await expectReadError(await zipBlob({ '__MACOSX/._chat.txt': 'x' }), 'zip_without_txt');
  });

  it('zip corrompido → invalid_zip', async () => {
    const good = await zipBlob({ '_chat.txt': CHAT });
    const bytes = new Uint8Array(await good.arrayBuffer());
    const truncated = bytes.slice(0, Math.floor(bytes.length / 2));
    await expectReadError(named([truncated.buffer], 'quebrado.zip'), 'invalid_zip');
    await expectReadError(named(['PK\x03\x04 isso não é um zip'], 'falso.zip'), 'invalid_zip');
  });

  it('texto descompactado acima do limite → too_large (sem descompactar tudo)', async () => {
    const big = await zipBlob({ '_chat.txt': CHAT.repeat(1000) });
    await expect(readExport(big, { maxTextBytes: 10_000 })).rejects.toMatchObject({ code: 'too_large' });
    await expect(readExport(big, { maxTextBytes: 1_000_000 })).resolves.toMatchObject({
      text: CHAT.repeat(1000),
    });
  });

  it('tamanho declarado falso no zip ainda é barrado durante a descompactação', async () => {
    const zip = await JSZip.loadAsync(
      await (await zipBlob({ '_chat.txt': CHAT.repeat(1000) })).arrayBuffer(),
    );
    const entry = zip.file('_chat.txt');
    expect(entry).not.toBeNull();
    (entry as unknown as { _data: { uncompressedSize: number } })._data.uncompressedSize = 1;
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    await expect(readExport(named([bytes.slice().buffer]), { maxTextBytes: 10_000 })).rejects.toMatchObject({
      code: 'too_large',
    });
  });

  it('arquivo maior que o limite → too_large antes de ler', async () => {
    await expect(readExport(named([CHAT], 'grande.txt'), { maxFileBytes: 10 })).rejects.toMatchObject({
      code: 'too_large',
    });
    await expect(readExport(named([CHAT], 'grande.txt'), { maxTextBytes: 10 })).rejects.toMatchObject({
      code: 'too_large',
    });
  });

  it('zip com .txt vazio → empty', async () => {
    await expectReadError(await zipBlob({ '_chat.txt': '' }), 'empty');
  });
});

// ---------------------------------------------------------------------------
// Ciclo 2
// ---------------------------------------------------------------------------

/** Bytes Latin-1 (Windows-1252) de um texto que só usa caracteres até U+00FF. */
function latin1(text: string): Uint8Array {
  return Uint8Array.from(text, (ch) => ch.charCodeAt(0));
}

describe('decodeText (P3)', () => {
  it('UTF-8 válido → utf-8', () => {
    const bytes = new TextEncoder().encode('João: <Mídia oculta>');
    expect(decodeText(bytes)).toEqual({ text: 'João: <Mídia oculta>', encoding: 'utf-8' });
  });

  it('bytes que não são UTF-8 → Windows-1252, sem U+FFFD', () => {
    const decoded = decodeText(latin1('João: áudio ocultado'));
    expect(decoded).toEqual({ text: 'João: áudio ocultado', encoding: 'windows-1252' });
    expect(decoded.text.includes(String.fromCharCode(0xfffd))).toBe(false);
  });
});

describe('readExport: codificação (P3)', () => {
  it('arquivo Latin-1: acentos preservados, aviso, e o parser classifica os marcadores', async () => {
    const text =
      '01/01/2026 10:00 - João: <Mídia oculta>\n01/01/2026 10:01 - Ana: Você apagou esta mensagem\n';
    const read = await readExport(named([latin1(text).buffer as ArrayBuffer], 'conversa.txt'));
    expect(read.encoding).toBe('windows-1252');
    expect(read.warnings).toHaveLength(1);
    expect(read.warnings[0]).toMatch(/não estava em UTF-8/);
    const chat = parseChat(read.text, { sourceName: read.sourceName, warnings: read.warnings });
    expect(chat.participants).toEqual(['Ana', 'João']);
    expect(chat.messages.map((m) => m.kind)).toEqual(['media_other', 'deleted']);
    expect(chat.warnings).toEqual(read.warnings);
  });

  it('Latin-1 dentro do zip também é detectado', async () => {
    const text = '01/01/2026 10:00 - João: oi\n01/01/2026 10:01 - Ana: olá\n';
    const read = await readExport(await zipBlob({ '_chat.txt': latin1(text) }));
    expect(read).toMatchObject({ text, encoding: 'windows-1252' });
  });
});

describe('readExport: escolha do .txt no zip (item 10)', () => {
  it('_chat.txt vazio não esconde a conversa de verdade', async () => {
    const file = await zipBlob({ '_chat.txt': '', 'Conversa do WhatsApp com Ana.txt': CHAT });
    expect((await readExport(file)).text).toBe(CHAT);
  });

  it('entre .txt sem nome conhecido, prefere o que parece conversa, mesmo menor', async () => {
    const file = await zipBlob({
      'anotacoes.txt': 'notas soltas sem data '.repeat(20),
      'conversa.txt': CHAT,
    });
    expect((await readExport(file)).text).toBe(CHAT);
  });

  it('nenhum .txt parece conversa: devolve o primeiro não vazio (o parser explica o erro)', async () => {
    const file = await zipBlob({ 'a.txt': 'curto', 'b.txt': 'um texto um pouco maior' });
    const read = await readExport(file);
    expect(read.text).toBe('um texto um pouco maior');
    expect(() => parseChat(read.text)).toThrow(ParseError);
  });

  it('todos os .txt vazios → empty', async () => {
    await expectReadError(await zipBlob({ '_chat.txt': '  ', 'outro.txt': '' }), 'empty');
  });
});

describe('readExport: zip inválido (itens 16 e 17)', () => {
  it('nome .zip sem a assinatura PK → invalid_zip; .txt com o mesmo conteúdo segue para o parser', async () => {
    const good = new Uint8Array(await (await zipBlob({ '_chat.txt': CHAT })).arrayBuffer());
    const broken = good.slice();
    broken[0] = 0;
    broken[1] = 0;
    await expectReadError(named([broken.buffer], 'WhatsApp Chat - Teste.zip'), 'invalid_zip');
    await expect(readExport(named([CHAT], 'Conversa.txt'))).resolves.toMatchObject({ text: CHAT });
  });

  it('byte trocado no conteúdo (CRC32 não confere) → invalid_zip', async () => {
    const zip = new JSZip();
    zip.file('_chat.txt', CHAT, { compression: 'STORE' });
    const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
    const at = new TextDecoder('latin1').decode(bytes).indexOf('Ana: oi');
    expect(at).toBeGreaterThan(0);
    const tampered = bytes.slice();
    tampered[at] = 'E'.charCodeAt(0);
    await expectReadError(named([tampered.buffer], 'x.zip'), 'invalid_zip');
    // Sem alteração, o mesmo zip STORE é lido normalmente.
    await expect(readExport(named([bytes.slice().buffer], 'x.zip'))).resolves.toMatchObject({ text: CHAT });
  });
});

describe('crc32', () => {
  it('confere com valores conhecidos', () => {
    expect(crc32(new TextEncoder().encode(''))).toBe(0);
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});

describe('ciclo 3 · item 6: escolha do .txt pela contagem de cabeçalhos de mensagem', () => {
  const NOTES = '01/03/2026 09:00 - backup de agenda\nnotas soltas\nmais notas';

  it('_chat.txt de anotações com uma data no começo não ganha da conversa', async () => {
    const out = await readExport(await zipBlob({ '_chat.txt': NOTES, 'conversa.txt': CHAT }));
    expect(out.text).toBe(CHAT);
  });

  it('conversa com quebras só com CR é reconhecida e ganha das anotações', async () => {
    const crChat = ['Exportação', '01/01/2026 10:00 - Ana: oi', '01/01/2026 10:01 - Bia: olá'].join('\r');
    const out = await readExport(await zipBlob({ '_chat.txt': crChat, 'notas.txt': NOTES }));
    expect(out.text).toBe(crChat);
    expect(parseChat(out.text, { warnings: out.warnings }).participants).toEqual(['Ana', 'Bia']);
  });

  it('_chat.txt com só 1 cabeçalho plausível (não parece conversa) perde para a conversa', async () => {
    const one = ['01/03/2026 09:00 - Ana: lembrar do backup', 'notas'].join('\n');
    const out = await readExport(await zipBlob({ '_chat.txt': one, 'conversa.txt': CHAT }));
    expect(out.text).toBe(CHAT);
  });

  it('dois que parecem conversa: vence a prioridade do nome (_chat.txt), mesmo com menos linhas', async () => {
    const other = '01/01/2026 11:00 - Caio: oi\n01/01/2026 11:01 - Davi: oi\n01/01/2026 11:02 - Caio: ok\n';
    const out = await readExport(await zipBlob({ 'outra.txt': other, '_chat.txt': CHAT }));
    expect(out.text).toBe(CHAT);
  });
});

describe('ciclo 3 · item 7: limite de texto conferido antes de ler o arquivo', () => {
  /** `readAll()`: algum pedaço além da assinatura (4 primeiros bytes) foi pedido. */
  function spyBlob(text: string, name: string): { file: ExportFile; readAll: () => boolean } {
    let read = false;
    const blob = named([text], name);
    const original = blob.slice.bind(blob);
    const originalAll = blob.arrayBuffer.bind(blob);
    Object.defineProperty(blob, 'slice', {
      value: (start?: number, end?: number) => {
        if ((end ?? blob.size) > 4) read = true;
        return original(start, end);
      },
    });
    Object.defineProperty(blob, 'arrayBuffer', {
      value: () => {
        read = true;
        return originalAll();
      },
    });
    return { file: blob, readAll: () => read };
  }

  it('.txt acima de maxTextBytes → too_large sem ler o arquivo inteiro', async () => {
    const { file, readAll } = spyBlob(CHAT, 'conversa.txt');
    const err = await readExport(file, { maxTextBytes: 10, maxFileBytes: 1000 }).catch((e: unknown) => e);
    expect((err as ParseError).code).toBe('too_large');
    expect(readAll()).toBe(false);
  });

  it('.txt dentro do limite é lido normalmente', async () => {
    const { file, readAll } = spyBlob(CHAT, 'conversa.txt');
    await expect(readExport(file, { maxTextBytes: 1000 })).resolves.toMatchObject({ text: CHAT });
    expect(readAll()).toBe(true);
  });
});

describe('verificação do ciclo 3 · itens 5 e 6: escolha do .txt no zip', () => {
  const RITA = ['01/03/2026 09:00 - Rita: Oi', '01/03/2026 09:01 - Rita: anotação'].join('\n');
  const TRIO = [
    '01/03/2026 10:00 - Ana: oi',
    '01/03/2026 10:01 - Bia: olá',
    '01/03/2026 10:02 - Ana: tudo bem?',
  ].join('\n');

  it('_chat.txt com anotações de uma pessoa só perde para a conversa de duas pessoas', async () => {
    const out = await readExport(await zipBlob({ '_chat.txt': RITA, 'conversa.txt': TRIO }));
    expect(out.text).toBe(TRIO);
  });

  it('empate em autores distintos: o nome (_chat.txt) desempata', async () => {
    const out = await readExport(await zipBlob({ 'conversa.txt': TRIO + '\n' + TRIO, '_chat.txt': CHAT }));
    expect(out.text).toBe(CHAT);
  });

  it('.txt irrelevante com CRC errado não impede abrir a conversa', async () => {
    const zip = new JSZip();
    zip.file('_chat.txt', CHAT, { compression: 'STORE' });
    zip.file('notas.txt', 'lembrete qualquer', { compression: 'STORE' });
    const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
    const at = new TextDecoder('latin1').decode(bytes).indexOf('lembrete');
    expect(at).toBeGreaterThan(0);
    const tampered = bytes.slice();
    tampered[at] = 'X'.charCodeAt(0);
    await expect(readExport(named([tampered.buffer], 'x.zip'))).resolves.toMatchObject({ text: CHAT });
  });

  it('CRC errado no .txt escolhido continua invalid_zip', async () => {
    const zip = new JSZip();
    zip.file('_chat.txt', CHAT, { compression: 'STORE' });
    zip.file('notas.txt', 'lembrete qualquer', { compression: 'STORE' });
    const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
    const at = new TextDecoder('latin1').decode(bytes).indexOf('Bia: ol');
    const tampered = bytes.slice();
    tampered[at] = 'X'.charCodeAt(0);
    await expectReadError(named([tampered.buffer], 'x.zip'), 'invalid_zip');
  });
});

describe('ciclo 4 (orquestrador): eventos com ":" não contam como autores na escolha do .txt', () => {
  it('um .txt de eventos "promoveu Equipe: X" não ganha da conversa de Ana e Bia', async () => {
    const events = Array.from(
      { length: 6 },
      (_, i) => `01/01/2026 10:0${i} - Ana promoveu Equipe ${i}: Vendas a admin`,
    ).join('\n');
    const chat = [
      '01/01/2026 10:00 - Ana: oi',
      '01/01/2026 10:01 - Bia: oi',
      '01/01/2026 10:02 - Ana: tudo?',
    ].join('\n');
    const file = await zipBlob({ 'a-eventos.txt': events, 'b-conversa.txt': chat });
    const { text } = await readExport(file);
    expect(text).toBe(chat);
    expect(() => parseChat(text)).not.toThrow();
  });
});

describe('QA final (T10): mensagem longa não esconde o segundo autor na escolha do .txt', () => {
  it('_chat.txt com 1.010 linhas de continuação ganha de notas.txt com dois "autores"', async () => {
    const chat = [
      '01/02/2026 21:01 - Ana: parte 1',
      ...Array.from({ length: 1010 }, (_, i) => `continuação ${i}`),
      '01/02/2026 21:02 - Bia: outra pessoa',
    ].join('\n');
    const notes = [
      '01/02/2026 21:01 - Carlos: <Media omitted>',
      '01/02/2026 21:02 - Daniela: <Media omitted>',
    ].join('\n');
    const file = await zipBlob({ '_chat.txt': chat, 'notas.txt': notes });
    const { text } = await readExport(file);
    expect(text).toBe(chat);
    expect(parseChat(text).participants).toEqual(['Ana', 'Bia']);
  });
});

describe('readAllBytes: leitura em blocos com progresso', () => {
  it('lê tudo, avisa a fração a cada bloco e termina em 1', async () => {
    const size = READ_CHUNK_BYTES * 2 + 123;
    const bytes = new Uint8Array(size).map((_, i) => i % 251);
    const fractions: number[] = [];
    const out = await readAllBytes(new Blob([bytes]), (f) => fractions.push(f));
    expect(out).toEqual(bytes);
    expect(fractions).toHaveLength(3);
    expect(fractions[0]).toBeCloseTo(READ_CHUNK_BYTES / size);
    expect(fractions.at(-1)).toBe(1);
    expect([...fractions].sort((x, y) => x - y)).toEqual(fractions);
  });

  it('arquivo vazio: devolve vazio sem progresso', async () => {
    const fractions: number[] = [];
    expect(await readAllBytes(new Blob([]), (f) => fractions.push(f))).toHaveLength(0);
    expect(fractions).toEqual([]);
  });

  it('erro do navegador ao ler um bloco passa adiante sem mudança', async () => {
    const blob = new Blob(['abc']);
    const failure = Object.assign(new Error('sem permissão'), { name: 'NotReadableError' });
    Object.defineProperty(blob, 'slice', {
      value: () => ({ arrayBuffer: () => Promise.reject(failure) }),
    });
    await expect(readAllBytes(blob)).rejects.toBe(failure);
  });

  it('arquivo que encolhe no meio da leitura → NotReadableError', async () => {
    const blob = new Blob(['abcdef']);
    Object.defineProperty(blob, 'slice', {
      value: () => new Blob([]),
    });
    await expect(readAllBytes(blob)).rejects.toMatchObject({ name: 'NotReadableError' });
  });

  it('readExport repassa o progresso da leitura (zip)', async () => {
    const file = await zipBlob({ 'Conversa do WhatsApp com Ana.txt': CHAT }, 'c.zip');
    const fractions: number[] = [];
    await readExport(file, { onReadProgress: (f) => fractions.push(f) });
    expect(fractions.at(-1)).toBe(1);
  });
});
