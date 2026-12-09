import JSZip from 'jszip';
import { ParseError } from './errors.ts';
import { detectPlatform, matchHeader } from './header.ts';
import { classifySystem } from './system.ts';
import { titleFromFileName } from './title.ts';
import { hasSpecialChars, isBlank, normalizeSpaces, stripBidi, stripLeadingBidi } from './text.ts';

/** Codificação em que o texto foi lido. */
export type TextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';

/** Texto da conversa e nome do arquivo de origem. */
export interface ExportText {
  text: string;
  /**
   * Nome do arquivo enviado (o `.zip`, se for zip); vazio se o `Blob` não tiver nome. Se o nome do `.zip`
   * não seguir o padrão do WhatsApp (renomeado ao passar por Drive, e-mail etc.) e o do `.txt` de dentro
   * seguir, vale o do `.txt`: é dele que `parseChat` tira o título.
   */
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

/** Opções de `readExport`: os limites e o progresso da leitura dos bytes. */
export interface ReadOptions extends ReadLimits {
  /**
   * Recebe a fração (0 a 1) dos bytes do arquivo já lidos, a cada bloco. No celular, um arquivo escolhido
   * do Google Drive chega aos poucos; o progresso mostra que a leitura está andando (e mantém vivo o
   * watchdog da UI, que desiste depois de um tempo sem mensagem do worker).
   */
  onReadProgress?: (fraction: number) => void;
}

/** Tamanho de cada bloco lido do arquivo. */
export const READ_CHUNK_BYTES = 4 * 1024 * 1024;

export const DEFAULT_MAX_FILE_BYTES = 1024 * 1024 * 1024;
export const DEFAULT_MAX_TEXT_BYTES = 200 * 1024 * 1024;

/** Quantos `.txt` do zip comparar, no máximo. */
const MAX_ZIP_CANDIDATES = 10;
/** Quantas linhas do começo olhar para medir se um texto parece conversa do WhatsApp. */
const SAMPLE_LINES = 1000;
/** Teto de linhas lidas pela amostra do zip (`SAMPLE_LINES` cabeçalhos ou isto × `SAMPLE_LINES` linhas). */
const MAX_SCAN_FACTOR = 50;
/** Mesmos separadores de linha do parser (CRLF, LF e CR sozinho). */
const LINE_BREAK = /\r\n|\n|\r/;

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

/** Texto escolhido dentro do zip e o caminho do `.txt` de onde veio (`null` se nenhum tinha conteúdo). */
interface ZipText extends DecodedText {
  entryName: string | null;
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

/** Quanto um texto parece conversa do WhatsApp (amostra das primeiras linhas). */
export interface ChatScore {
  /** Autores distintos em cabeçalhos de mensagem válidos ("Nome: …"). */
  authors: number;
  /** Cabeçalhos plausíveis: data/hora válida + "Nome: " ou linha de sistema conhecida. */
  heads: number;
}

/**
 * Mede, nos primeiros cabeçalhos (mesmos separadores do parser), quantos autores distintos e quantos
 * cabeçalhos plausíveis o texto tem. Usado para escolher o `.txt` da conversa dentro do zip: anotações
 * com datas (um autor só) não ganham de uma conversa.
 */
export function chatScore(text: string): ChatScore {
  const authors = new Set<string>();
  let heads = 0;
  // A amostra conta cabeçalhos, não linhas: mensagens longas (muitas linhas de continuação) não escondem o
  // segundo autor. O teto de linhas lidas limita o custo em `.txt` que não é conversa.
  for (const raw of text.split(LINE_BREAK, SAMPLE_LINES * MAX_SCAN_FACTOR)) {
    if (heads >= SAMPLE_LINES) break;
    const line = hasSpecialChars(raw) ? stripLeadingBidi(normalizeSpaces(raw)) : raw;
    const platform = detectPlatform(line);
    if (platform === null) continue;
    const header = matchHeader(line, platform);
    if (header === null || !header.ok) continue;
    const rest = stripBidi(header.rest);
    const colon = rest.indexOf(': ');
    // Evento conhecido primeiro: "Ana promoveu Equipe: Vendas a admin" tem ": ", mas não é autor.
    if (classifySystem(rest) !== null) {
      heads++;
    } else if (colon > 0) {
      heads++;
      authors.add(rest.slice(0, colon).trim());
    }
  }
  return { authors: authors.size, heads };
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

async function readZip(bytes: Uint8Array, maxTextBytes: number): Promise<ZipText> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new ParseError('invalid_zip');
  }

  // Candidatos: maior prioridade primeiro; empate → maior tamanho declarado. Escolha pelos cabeçalhos de
  // mensagem plausíveis na amostra (ver `looksBetter`). Sem nenhum, o primeiro não vazio (o parser
  // explica o erro).
  const candidates: { entry: JSZip.JSZipObject; priority: number; size: number }[] = [];
  zip.forEach((path, entry) => {
    if (entry.dir) return;
    const priority = txtPriority(path);
    if (priority > 0) candidates.push({ entry, priority, size: declaredSize(entry) });
  });
  if (candidates.length === 0) throw new ParseError('zip_without_txt');
  candidates.sort((a, b) => b.priority - a.priority || b.size - a.size);

  // Escolha (itens 5 e 6 da verificação do ciclo 3): o `.txt` com cabeçalhos plausíveis e mais autores
  // distintos; o nome (ordem de prioridade) só desempata. O CRC32 só é conferido no `.txt` escolhido: um
  // `.txt` irrelevante corrompido (ou grande demais para o orçamento) não impede abrir a conversa.
  type Picked = { decoded: DecodedText; data: Uint8Array; entry: JSZip.JSZipObject; score: ChatScore };
  let best: Picked | null = null;
  let fallback: Picked | null = null;
  let firstError: unknown = null;
  let budget = 2 * maxTextBytes;
  for (const { entry } of candidates.slice(0, MAX_ZIP_CANDIDATES)) {
    let data: Uint8Array;
    try {
      data = await inflateWithLimit(entry, Math.min(maxTextBytes, budget));
    } catch (err) {
      firstError ??= err;
      continue;
    }
    budget -= data.length;
    const decoded = decodeText(data);
    if (isBlank(decoded.text)) continue;
    const score = chatScore(decoded.text);
    const picked = { decoded, data, entry, score };
    fallback ??= picked;
    if (score.heads === 0) continue;
    // Os candidatos vêm em ordem de prioridade do nome: no empate de autores, fica o que veio antes.
    if (best === null || score.authors > best.score.authors) best = picked;
  }
  const chosen = best ?? fallback;
  if (chosen === null) {
    if (firstError !== null) throw firstError;
    return { text: '', encoding: 'utf-8', entryName: null };
  }
  // Integridade: o JSZip confere o tamanho, mas não o CRC32 no modo em fluxo; conferimos aqui.
  const crc = declaredCrc(chosen.entry);
  if (crc !== null && crc32(chosen.data) !== crc) throw new ParseError('invalid_zip');
  return { ...chosen.decoded, entryName: chosen.entry.name };
}

/** O arquivo mudou de tamanho no meio da leitura: tratado como arquivo local ilegível (`NotReadableError`). */
function sizeChanged(): Error {
  const error = new Error('o arquivo mudou de tamanho durante a leitura');
  error.name = 'NotReadableError';
  return error;
}

/**
 * Lê todos os bytes do arquivo em blocos de `READ_CHUNK_BYTES`, avisando o progresso a cada bloco.
 * Erros do navegador ao ler o arquivo (`NotReadableError` etc.) passam adiante sem mudança.
 */
export async function readAllBytes(file: Blob, onProgress?: (fraction: number) => void): Promise<Uint8Array> {
  const size = file.size;
  const out = new Uint8Array(size);
  let offset = 0;
  while (offset < size) {
    const chunk = new Uint8Array(await file.slice(offset, offset + READ_CHUNK_BYTES).arrayBuffer());
    if (chunk.length === 0 || offset + chunk.length > size) throw sizeChanged();
    out.set(chunk, offset);
    offset += chunk.length;
    onProgress?.(offset / size);
  }
  return out;
}

/**
 * Lê o arquivo exportado (`.txt` ou `.zip`). O zip é reconhecido pela assinatura; um arquivo com nome
 * `.zip` sem a assinatura é tratado como zip corrompido.
 * Lança `ParseError` (`empty`, `too_large`, `invalid_zip`, `zip_without_txt`) com mensagem em pt-BR.
 */
export async function readExport(file: ExportFile, options: ReadOptions = {}): Promise<ExportText> {
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  const maxTextBytes = options.maxTextBytes ?? DEFAULT_MAX_TEXT_BYTES;
  let sourceName = file.name ?? '';
  if (file.size === 0) throw new ParseError('empty');
  if (file.size > maxFileBytes) throw new ParseError('too_large');
  // Só a assinatura primeiro: os limites são conferidos ANTES de ler o arquivo inteiro na memória.
  const signature = new Uint8Array(await file.slice(0, 4).arrayBuffer());

  let decoded: DecodedText;
  if (isZip(signature)) {
    // No zip, o tamanho descompactado é conferido (declarado e em fluxo) antes de descompactar.
    const zipped = await readZip(await readAllBytes(file, options.onReadProgress), maxTextBytes);
    decoded = zipped;
    if (
      titleFromFileName(sourceName) === undefined &&
      titleFromFileName(zipped.entryName ?? '') !== undefined
    ) {
      sourceName = zipped.entryName ?? sourceName;
    }
  } else if (/\.zip$/i.test(sourceName)) {
    throw new ParseError('invalid_zip');
  } else {
    if (file.size > maxTextBytes) throw new ParseError('too_large');
    decoded = decodeText(await readAllBytes(file, options.onReadProgress));
  }
  if (isBlank(decoded.text)) throw new ParseError('empty');
  const warnings = decoded.encoding === 'windows-1252' ? [LATIN1_WARNING] : [];
  return { text: decoded.text, sourceName, encoding: decoded.encoding, warnings };
}
