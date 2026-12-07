import JSZip from 'jszip';
import { ParseError } from './errors.ts';

/** Texto da conversa e nome do arquivo de origem. */
export interface ExportText {
  text: string;
  /** Nome do arquivo enviado (o `.zip`, se for zip); vazio se o `Blob` não tiver nome. */
  sourceName: string;
}

/** Arquivo recebido do usuário (`File` no navegador; `Blob` com `name` opcional no Worker e nos testes). */
export type ExportFile = Blob & { name?: string };

function isZip(bytes: Uint8Array): boolean {
  // "PK\x03\x04" (zip com arquivos) ou "PK\x05\x06" (zip vazio).
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

/** Decodifica o texto: UTF-8 (sem BOM) ou UTF-16 quando houver BOM de UTF-16. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes);
  }
  // `TextDecoder` já descarta o BOM de UTF-8; bytes inválidos viram U+FFFD em vez de erro.
  return new TextDecoder('utf-8').decode(bytes);
}

function baseName(path: string): string {
  return path.split('/').pop() ?? path;
}

/**
 * Prioridade do `.txt` dentro do zip: `_chat.txt` (iPhone) > nome no padrão do WhatsApp (Android) >
 * qualquer `.txt`. Arquivos de metadados do macOS (`__MACOSX/`, `._x`) ficam de fora.
 */
function txtPriority(path: string): number {
  const name = baseName(path);
  if (path.startsWith('__MACOSX/') || name.startsWith('._') || !/\.txt$/i.test(name)) return 0;
  if (name.toLowerCase() === '_chat.txt') return 3;
  if (/^(?:Conversa do WhatsApp|Conversa no WhatsApp|WhatsApp Chat)/i.test(name)) return 2;
  return 1;
}

async function readZip(bytes: Uint8Array): Promise<string> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new ParseError('invalid_zip');
  }

  let best = 0;
  let candidates: JSZip.JSZipObject[] = [];
  zip.forEach((path, entry) => {
    if (entry.dir) return;
    const p = txtPriority(path);
    if (p > best) {
      best = p;
      candidates = [entry];
    } else if (p === best && p > 0) {
      candidates.push(entry);
    }
  });
  if (candidates.length === 0) throw new ParseError('zip_without_txt');

  // Empate: fica o maior texto (a conversa costuma ser o maior .txt).
  let chosen = '';
  for (const entry of candidates) {
    let data: Uint8Array;
    try {
      data = await entry.async('uint8array');
    } catch {
      throw new ParseError('invalid_zip');
    }
    const text = decodeText(data);
    if (text.length > chosen.length) chosen = text;
  }
  return chosen;
}

/**
 * Lê o arquivo exportado (`.txt` ou `.zip`). O zip é reconhecido pela assinatura, não pela extensão.
 * Lança `ParseError` (`empty`, `invalid_zip`, `zip_without_txt`) com mensagem em pt-BR.
 */
export async function readExport(file: ExportFile): Promise<ExportText> {
  const sourceName = file.name ?? '';
  if (file.size === 0) throw new ParseError('empty');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = isZip(bytes) ? await readZip(bytes) : decodeText(bytes);
  if (text.trim() === '') throw new ParseError('empty');
  return { text, sourceName };
}
