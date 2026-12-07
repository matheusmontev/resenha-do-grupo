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

/** Limites de leitura (bytes). Conversas exportadas sem mídia ficam muito abaixo disso. */
export interface ReadLimits {
  /** Tamanho máximo do arquivo enviado (`.txt` ou `.zip`). Padrão: 1 GB. */
  maxFileBytes?: number;
  /** Tamanho máximo do texto da conversa, já descompactado. Padrão: 200 MB. */
  maxTextBytes?: number;
}

export const DEFAULT_MAX_FILE_BYTES = 1024 * 1024 * 1024;
export const DEFAULT_MAX_TEXT_BYTES = 200 * 1024 * 1024;

/** Tamanho declarado no zip (campo interno do JSZip; pode ser falso, por isso o fluxo também é limitado). */
function declaredSize(entry: JSZip.JSZipObject): number {
  const size = (entry as unknown as { _data?: { uncompressedSize?: unknown } })._data?.uncompressedSize;
  return typeof size === 'number' && Number.isFinite(size) ? size : 0;
}

/** `internalStream` existe no JSZip 3, mas não está nos tipos publicados. */
type StreamableEntry = { internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array> };

/** Descompacta em fluxo e para assim que passar do limite (protege contra "zip bomb"). */
function inflateWithLimit(entry: JSZip.JSZipObject, maxBytes: number): Promise<Uint8Array> {
  if (declaredSize(entry) > maxBytes) return Promise.reject(new ParseError('too_large'));
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let done = false;
    let stream: JSZip.JSZipStreamHelper<Uint8Array>;
    try {
      stream = (entry as unknown as StreamableEntry).internalStream('uint8array');
    } catch {
      reject(new ParseError('invalid_zip'));
      return;
    }
    stream
      .on('data', (chunk) => {
        if (done) return;
        total += chunk.length;
        if (total > maxBytes) {
          done = true;
          stream.pause();
          reject(new ParseError('too_large'));
          return;
        }
        chunks.push(chunk);
      })
      .on('error', () => {
        if (done) return;
        done = true;
        reject(new ParseError('invalid_zip'));
      })
      .on('end', () => {
        if (done) return;
        done = true;
        const out = new Uint8Array(total);
        let offset = 0;
        for (const c of chunks) {
          out.set(c, offset);
          offset += c.length;
        }
        resolve(out);
      })
      .resume();
  });
}

async function readZip(bytes: Uint8Array, maxTextBytes: number): Promise<string> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new ParseError('invalid_zip');
  }

  // Melhor candidato: maior prioridade; empate → maior tamanho declarado (a conversa costuma ser o
  // maior .txt). Só esse é descompactado.
  let chosen: JSZip.JSZipObject | null = null;
  let best = 0;
  let bestSize = -1;
  zip.forEach((path, entry) => {
    if (entry.dir) return;
    const p = txtPriority(path);
    if (p === 0) return;
    const size = declaredSize(entry);
    if (p > best || (p === best && size > bestSize)) {
      chosen = entry;
      best = p;
      bestSize = size;
    }
  });
  if (chosen === null) throw new ParseError('zip_without_txt');
  return decodeText(await inflateWithLimit(chosen, maxTextBytes));
}

/**
 * Lê o arquivo exportado (`.txt` ou `.zip`). O zip é reconhecido pela assinatura, não pela extensão.
 * Lança `ParseError` (`empty`, `too_large`, `invalid_zip`, `zip_without_txt`) com mensagem em pt-BR.
 */
export async function readExport(file: ExportFile, limits: ReadLimits = {}): Promise<ExportText> {
  const maxFileBytes = limits.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  const maxTextBytes = limits.maxTextBytes ?? DEFAULT_MAX_TEXT_BYTES;
  const sourceName = file.name ?? '';
  if (file.size === 0) throw new ParseError('empty');
  if (file.size > maxFileBytes) throw new ParseError('too_large');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text: string;
  if (isZip(bytes)) {
    text = await readZip(bytes, maxTextBytes);
  } else {
    if (bytes.length > maxTextBytes) throw new ParseError('too_large');
    text = decodeText(bytes);
  }
  if (text.trim() === '') throw new ParseError('empty');
  return { text, sourceName };
}
