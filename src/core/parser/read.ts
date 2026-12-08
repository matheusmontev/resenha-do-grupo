import JSZip from 'jszip';
import { ParseError } from './errors.ts';
import { detectPlatform } from './header.ts';
import { hasSpecialChars, isBlank, normalizeSpaces, stripLeadingBidi } from './text.ts';

/** Codificação em que o texto foi lido. */
export type TextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';

/** Texto da conversa e nome do arquivo de origem. */
export interface ExportText {
  text: string;
  /** Nome do arquivo enviado (o `.zip`, se for zip); vazio se o `Blob` não tiver nome. */
  sourceName: string;
  /** Codificação usada para ler o texto. */
  encoding: TextEncoding;
  /**
   * Avisos da leitura, em pt-BR (ex.: arquivo fora de UTF-8). Repasse para
   * `parseChat(text, { warnings })` para que apareçam em `ParsedChat.warnings`.
   */
  warnings: string[];
}

/** Arquivo recebido do usuário (`File` no navegador; `Blob` com `name` opcional no Worker e nos testes). */
export type ExportFile = Blob & { name?: string };

/** Limites de leitura (bytes). Conversas exportadas sem mídia ficam muito abaixo disso. */
export interface ReadLimits {
  /** Tamanho máximo do arquivo enviado (`.txt` ou `.zip`). Padrão: 1 GB. */
  maxFileBytes?: number;
  /** Tamanho máximo do texto da conversa, já descompactado. Padrão: 200 MB. */
  maxTextBytes?: number;
}

export const DEFAULT_MAX_FILE_BYTES = 1024 * 1024 * 1024;
export const DEFAULT_MAX_TEXT_BYTES = 200 * 1024 * 1024;

/** Quantos `.txt` do zip testar, no máximo, até achar um que pareça conversa. */
const MAX_ZIP_CANDIDATES = 10;
/** Quantas linhas do começo olhar para decidir se um texto parece conversa do WhatsApp. */
const SAMPLE_LINES = 200;

export const LATIN1_WARNING =
  'O arquivo não estava em UTF-8, então lemos como Windows-1252 (Latin-1). Se algum acento aparecer estranho, exporte a conversa de novo pelo WhatsApp.';

function isZip(bytes: Uint8Array): boolean {
  // "PK\x03\x04" (zip com arquivos) ou "PK\x05\x06" (zip vazio).
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

/** Texto decodificado e a codificação usada. */
export interface DecodedText {
  text: string;
  encoding: TextEncoding;
}

/**
 * Decodifica o texto: UTF-16 quando houver BOM de UTF-16; senão UTF-8 estrito (BOM removido). Se os bytes
 * não forem UTF-8 válido, lê como Windows-1252 (P3): acentos nunca viram U+FFFD em silêncio.
 */
export function decodeText(bytes: Uint8Array): DecodedText {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'utf-16le' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(bytes), encoding: 'utf-16be' };
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' };
  }
}

/** `true` se alguma das primeiras linhas tem cabeçalho de data/hora válido do WhatsApp. */
export function looksLikeChat(text: string): boolean {
  let start = 0;
  for (let n = 0; n < SAMPLE_LINES && start < text.length; n++) {
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    const raw = text.slice(start, end).replace(/\r$/, '');
    const line = hasSpecialChars(raw) ? stripLeadingBidi(normalizeSpaces(raw)) : raw;
    if (detectPlatform(line) !== null) return true;
    start = end + 1;
  }
  return false;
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

/** Campos internos do JSZip (não estão nos tipos publicados). */
type EntryInternals = {
  _data?: { uncompressedSize?: unknown; crc32?: unknown };
  internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>;
};

/** Tamanho declarado no zip (pode ser falso, por isso o fluxo também é limitado). */
function declaredSize(entry: JSZip.JSZipObject): number {
  const size = (entry as unknown as EntryInternals)._data?.uncompressedSize;
  return typeof size === 'number' && Number.isFinite(size) ? size : 0;
}

/** CRC32 declarado no zip; `null` se o JSZip não expuser. */
function declaredCrc(entry: JSZip.JSZipObject): number | null {
  const crc = (entry as unknown as EntryInternals)._data?.crc32;
  return typeof crc === 'number' && Number.isFinite(crc) ? crc >>> 0 : null;
}

let crcTable: Uint32Array | null = null;

/** CRC32 (o mesmo do formato zip). */
export function crc32(bytes: Uint8Array): number {
  if (crcTable === null) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = (crcTable[(crc ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Descompacta em fluxo e para assim que passar do limite (protege contra "zip bomb"). */
function inflateWithLimit(entry: JSZip.JSZipObject, maxBytes: number): Promise<Uint8Array> {
  if (declaredSize(entry) > maxBytes) return Promise.reject(new ParseError('too_large'));
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let done = false;
    let stream: JSZip.JSZipStreamHelper<Uint8Array>;
    try {
      stream = (entry as unknown as EntryInternals).internalStream('uint8array');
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

async function readZip(bytes: Uint8Array, maxTextBytes: number): Promise<DecodedText> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new ParseError('invalid_zip');
  }

  // Candidatos: maior prioridade primeiro; empate → maior tamanho declarado (a conversa costuma ser o
  // maior .txt). Testa um por vez e fica com o primeiro que não está vazio e parece conversa.
  const candidates: { entry: JSZip.JSZipObject; priority: number; size: number }[] = [];
  zip.forEach((path, entry) => {
    if (entry.dir) return;
    const priority = txtPriority(path);
    if (priority > 0) candidates.push({ entry, priority, size: declaredSize(entry) });
  });
  if (candidates.length === 0) throw new ParseError('zip_without_txt');
  candidates.sort((a, b) => b.priority - a.priority || b.size - a.size);

  let fallback: DecodedText | null = null;
  let budget = 2 * maxTextBytes;
  for (const { entry } of candidates.slice(0, MAX_ZIP_CANDIDATES)) {
    const data = await inflateWithLimit(entry, Math.min(maxTextBytes, budget));
    budget -= data.length;
    // Integridade: o JSZip confere o tamanho, mas não o CRC32 no modo em fluxo; conferimos aqui.
    const crc = declaredCrc(entry);
    if (crc !== null && crc32(data) !== crc) throw new ParseError('invalid_zip');
    const decoded = decodeText(data);
    if (isBlank(decoded.text)) continue;
    if (looksLikeChat(decoded.text)) return decoded;
    fallback ??= decoded;
  }
  // Nenhum parece conversa: devolve o primeiro não vazio (o parser explica o erro) ou vazio.
  return fallback ?? { text: '', encoding: 'utf-8' };
}

/**
 * Lê o arquivo exportado (`.txt` ou `.zip`). O zip é reconhecido pela assinatura; um arquivo com nome
 * `.zip` sem a assinatura é tratado como zip corrompido.
 * Lança `ParseError` (`empty`, `too_large`, `invalid_zip`, `zip_without_txt`) com mensagem em pt-BR.
 */
export async function readExport(file: ExportFile, limits: ReadLimits = {}): Promise<ExportText> {
  const maxFileBytes = limits.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  const maxTextBytes = limits.maxTextBytes ?? DEFAULT_MAX_TEXT_BYTES;
  const sourceName = file.name ?? '';
  if (file.size === 0) throw new ParseError('empty');
  if (file.size > maxFileBytes) throw new ParseError('too_large');
  const bytes = new Uint8Array(await file.arrayBuffer());

  let decoded: DecodedText;
  if (isZip(bytes)) {
    decoded = await readZip(bytes, maxTextBytes);
  } else if (/\.zip$/i.test(sourceName)) {
    throw new ParseError('invalid_zip');
  } else {
    if (bytes.length > maxTextBytes) throw new ParseError('too_large');
    decoded = decodeText(bytes);
  }
  if (isBlank(decoded.text)) throw new ParseError('empty');
  const warnings = decoded.encoding === 'windows-1252' ? [LATIN1_WARNING] : [];
  return { text: decoded.text, sourceName, encoding: decoded.encoding, warnings };
}
