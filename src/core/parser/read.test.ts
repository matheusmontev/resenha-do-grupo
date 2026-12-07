import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { ParseError } from './errors.ts';
import type { ParseErrorCode } from './errors.ts';
import { parseChat } from './parse.ts';
import { decodeText, readExport } from './read.ts';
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
    await expect(readExport(file)).resolves.toEqual({
      text: CHAT,
      sourceName: 'Conversa do WhatsApp com Ana.txt',
    });
  });

  it('remove o BOM de UTF-8', async () => {
    const { text } = await readExport(named([BOM + CHAT], 'x.txt'));
    expect(text).toBe(CHAT);
  });

  it('Blob sem nome → sourceName vazio', async () => {
    await expect(readExport(named([CHAT]))).resolves.toEqual({ text: CHAT, sourceName: '' });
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
    await expect(readExport(file)).resolves.toEqual({ text: CHAT, sourceName: 'disfarcado.txt' });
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

describe('decodeText', () => {
  it('bytes inválidos viram U+FFFD em vez de erro', () => {
    expect(decodeText(new Uint8Array([0x6f, 0x69, 0xff]))).toBe('oi' + String.fromCharCode(0xfffd));
  });
});
