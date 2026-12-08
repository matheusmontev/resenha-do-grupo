/**
 * Link compartilhável (Tarefa 8): o relatório vai compactado no fragmento `#` de `/r#…`.
 *
 * Formato do fragmento: `v1.<base64url(CRC32(D) em 4 bytes big-endian + D)>`, com D = deflate-raw(JSON).
 * O CRC cobre os bytes compactados: até bits de sobra no fim do DEFLATE (que não mudam o JSON) contam.
 * O `#` nunca vai ao servidor.
 *
 * **Integridade, não autenticidade:** o CRC32 só detecta link corrompido (caractere trocado, cortado, colado
 * pela metade). Não é assinatura: quem quiser pode montar um link válido com outros números. Por isso a volta
 * ainda valida forma, limites e invariantes, e nada do link é tratado como confiável além disso.
 *
 * **D1 — projeção com lista EXPLÍCITA de campos permitidos.** O JSON não é o `ChatStats`: é uma tupla
 * posicional montada campo a campo por `project` (abaixo). Só entram números, nomes, chaves de emoji,
 * datas e o título. Ficam fora, por construção:
 * - texto de mensagens e `SystemEvent.raw` (nem existem no `ChatStats`);
 * - `topWords` da conversa e de cada pessoa (voltam como `[]`);
 * - troféus e perfis: são **recalculados** na volta com `buildReport` (T5), a partir das estatísticas sem
 *   palavras. Assim o link não leva frase nenhuma, e o destaque "Palavra favorita" (`FAVORITE_WORD_LABEL`)
 *   simplesmente não existe no relatório aberto pelo link.
 *
 * Chaves de emoji: só uma chave canônica inteira do motor (≤ 3 ZWJ, E7) e curta; fora disso a chave é descartada
 * (na ida e na volta). Descartar uma entrada de um top nunca quebra as invariantes (as somas só diminuem).
 *
 * Na volta, o relatório precisa passar em `isReportShape` e em `checkReport`; senão, `LinkError('invalid')`.
 * Funções `async` porque `CompressionStream`/`DecompressionStream` são streams (navegador e Node 22+).
 */
import { checkReport } from '../invariants.ts';
import { extractEmojis } from '../stats/emoji.ts';
import { buildReport } from '../trophies/index.ts';
import type { ChatStats, Count, MediaCounts, PairStats, PersonStats, Report } from '../types.ts';
import { isReportShape } from '../../worker/reportShape.ts';

/** Versão do esquema do link (independente de `ChatStats.schemaVersion`, D1). */
export const LINK_VERSION = 1;
const PREFIX = `v${LINK_VERSION}.`;

/** Maior fragmento aceito (caracteres). Links reais de 50 pessoas ficam bem abaixo disso. */
export const MAX_HASH_CHARS = 64_000;
/** Maior JSON descompactado aceito (bytes): barra "bombas" de compressão. */
export const MAX_JSON_BYTES = 1_000_000;
/** Limites das listas, iguais aos do contrato (`types.ts`) — conferidos antes de expandir. */
const MAX_REPLY_PAIRS = 20;
const MAX_CHAT_EMOJIS = 20;
const MAX_PERSON_EMOJIS = 5;
/** Teto de pessoas no link (bem acima de um grupo do WhatsApp, que tem no máximo ~1 024 membros). */
const MAX_PEOPLE = 2_000;
/** Período máximo (100 anos): limita os laços por dia/mês das invariantes. */
const MAX_RANGE_DAYS = 36_525;
/** Tamanho a partir do qual o link fica longo demais para alguns apps (a UI avisa e sugere os cards). */
export const LONG_LINK_CHARS = 8_000;

export type LinkErrorCode = 'empty' | 'unsupported_version' | 'too_large' | 'corrupted' | 'invalid';

const LINK_ERROR_MESSAGES: Record<LinkErrorCode, string> = {
  empty: 'Este endereço não traz nenhuma resenha. Confira se o link foi copiado inteiro.',
  unsupported_version:
    'Este link foi feito por outra versão da Resenha do Grupo e não dá para abrir aqui. Peça um link novo.',
  too_large: 'Este link é grande demais para ser uma resenha. Confira se ele foi copiado certinho.',
  corrupted: 'Este link está incompleto ou corrompido. Confira se ele foi copiado inteiro.',
  invalid: 'Os dados deste link não formam uma resenha válida. Peça um link novo.',
};

/** Erro tipado do link: `code` para a lógica, `message` em pt-BR para a tela (sem trecho do link). */
export class LinkError extends Error {
  readonly code: LinkErrorCode;
  constructor(code: LinkErrorCode, options?: { cause?: unknown }) {
    super(LINK_ERROR_MESSAGES[code], options);
    this.name = 'LinkError';
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Chaves de emoji
// ---------------------------------------------------------------------------

const MAX_EMOJI_KEY_LENGTH = 40;

/**
 * `true` se a chave pode ir para o link: é exatamente **uma** chave canônica que o motor reconheceria
 * (`extractEmojis(key)` devolve `[key]`). Isso já garante ≤ 3 ZWJ (E7), tags só nas 3 bandeiras válidas e
 * nada de texto solto (letras, dígitos sem tecla, espaços). Também limita o tamanho.
 */
export function isSafeEmojiKey(key: string): boolean {
  if (key.length === 0 || key.length > MAX_EMOJI_KEY_LENGTH) return false;
  const found = extractEmojis(key);
  return found.length === 1 && found[0] === key;
}

const safeEmojis = (list: readonly Count[]): Count[] => list.filter((c) => isSafeEmojiKey(c.key));

// ---------------------------------------------------------------------------
// Projeção (lista explícita de campos) ⇄ ChatStats
// ---------------------------------------------------------------------------

type Pair2 = [string, number];
type PersonTuple = [
  name: string,
  messages: number,
  words: number,
  chars: number,
  avgWordsPerMessage: number,
  deleted: number,
  edited: number,
  questions: number,
  laughs: number,
  emojis: number,
  conversationStarts: number,
  medianReplyMinutes: number | null,
  activeDays: number,
  firstMessageAt: number,
  lastMessageAt: number,
  longestStreakDays: number,
  longestMessageWords: number,
  longestMonologue: number,
  nightMessages: number,
  earlyMessages: number,
  media: number[],
  topEmojis: Pair2[],
  byHour: number[],
  byWeekday: number[],
];
/** `[índice da pessoa, count]`, na ordem original da lista. */
type IndexCount = [number, number];
type PairTuple = [
  starts: IndexCount[],
  goodMorning: IndexCount[],
  goodNight: IndexCount[],
  loveWords: IndexCount[],
  /** Count = minutos. */
  medianReplyMinutes: IndexCount[],
  longestCallOrSilenceHours: number,
];
type Projection = [
  version: number,
  title: string | null,
  isGroup: 0 | 1,
  range: [number, number, number],
  totals: number[],
  people: PersonTuple[],
  byMonth: Pair2[],
  byWeekday: number[],
  heatmap: number[][],
  topEmojis: Pair2[],
  busiestDay: [string, number],
  longestStreak: [string, string, number],
  longestSilence: [number, number, number],
  /** [índice de `from`, índice de `to`, count]. */
  replyPairs: [number, number, number][],
  events: number[],
  pair: PairTuple | null,
];

const TOTAL_KEYS = [
  'messages',
  'words',
  'media',
  'audios',
  'stickers',
  'deleted',
  'edited',
  'laughs',
  'emojis',
  'activeDays',
  'participants',
] as const satisfies readonly (keyof ChatStats['totals'])[];
const MEDIA_KEYS = [
  'image',
  'video',
  'audio',
  'sticker',
  'gif',
  'document',
  'other',
] as const satisfies readonly (keyof MediaCounts)[];
const EVENT_KEYS = [
  'joined',
  'left',
  'added',
  'removed',
  'renamed',
] as const satisfies readonly (keyof ChatStats['events'])[];

const pairs = (list: readonly Count[]): Pair2[] => list.map((c) => [c.key, c.count]);

function projectPerson(p: PersonStats): PersonTuple {
  return [
    p.name,
    p.messages,
    p.words,
    p.chars,
    p.avgWordsPerMessage,
    p.deleted,
    p.edited,
    p.questions,
    p.laughs,
    p.emojis,
    p.conversationStarts,
    p.medianReplyMinutes,
    p.activeDays,
    p.firstMessageAt,
    p.lastMessageAt,
    p.longestStreakDays,
    p.longestMessageWords,
    p.longestMonologue,
    p.nightMessages,
    p.earlyMessages,
    MEDIA_KEYS.map((k) => p.media[k]),
    pairs(safeEmojis(p.topEmojis)),
    [...p.byHour],
    [...p.byWeekday],
    // `topWords` fica de fora (D1).
  ];
}

/** Projeção D1: só os campos listados aqui vão para o link. */
export function project(stats: ChatStats): Projection {
  const index = new Map(stats.people.map((p, i) => [p.name, i]));
  const idx = (name: string): number => {
    const i = index.get(name);
    if (i === undefined) throw new Error(`link: nome fora de stats.people: ${JSON.stringify(name)}`);
    return i;
  };
  const byPerson = (list: readonly Count[]): IndexCount[] => list.map((c) => [idx(c.key), c.count]);
  const pair = stats.pair;
  return [
    LINK_VERSION,
    stats.title ?? null,
    stats.isGroup ? 1 : 0,
    [stats.range.start, stats.range.end, stats.range.days],
    TOTAL_KEYS.map((k) => stats.totals[k]),
    stats.people.map(projectPerson),
    pairs(stats.byMonth),
    [...stats.byWeekday],
    stats.heatmap.map((row) => [...row]),
    pairs(safeEmojis(stats.topEmojis)),
    [stats.busiestDay.date, stats.busiestDay.count],
    [stats.longestStreak.start, stats.longestStreak.end, stats.longestStreak.days],
    [stats.longestSilence.start, stats.longestSilence.end, stats.longestSilence.hours],
    stats.replyPairs.map((r) => [idx(r.from), idx(r.to), r.count]),
    EVENT_KEYS.map((k) => stats.events[k]),
    pair
      ? [
          byPerson(pair.starts),
          byPerson(pair.goodMorning),
          byPerson(pair.goodNight),
          byPerson(pair.loveWords),
          byPerson(pair.medianReplyMinutes),
          pair.longestCallOrSilenceHours,
        ]
      : null,
  ];
}

// Leitura defensiva da projeção decodificada: qualquer forma inesperada vira `LinkError('invalid')`.
class Shape extends Error {}
const arr = (v: unknown, length?: number): unknown[] => {
  if (!Array.isArray(v) || (length !== undefined && v.length !== length)) throw new Shape();
  return dense(v);
};
/** Lista com no máximo `max` itens; o tamanho é conferido ANTES de olhar (ou expandir) qualquer item. */
const upTo = (v: unknown, max: number): unknown[] => {
  if (!Array.isArray(v) || v.length > max) throw new Shape();
  return dense(v);
};
const dense = (v: unknown[]): unknown[] => {
  for (let i = 0; i < v.length; i++) if (!Object.hasOwn(v, i)) throw new Shape();
  return v;
};
/** Contagem: inteiro seguro ≥ 0 (acima de `MAX_SAFE_INTEGER` a conta deixa de ser exata). */
const num = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) throw new Shape();
  return v;
};
/** Medida fracionária (médias, minutos, horas): finita e ≥ 0. */
const real = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new Shape();
  return v;
};
/** Timestamp (ms): inteiro seguro (pode ser negativo, antes de 1970). */
const ts = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) throw new Shape();
  return v;
};
const str = (v: unknown): string => {
  if (typeof v !== 'string') throw new Shape();
  return v;
};
const nums = (v: unknown, length?: number): number[] => arr(v, length).map(num);
const countList = (v: unknown, max: number): Count[] =>
  upTo(v, max).map((item) => {
    const [key, count] = arr(item, 2);
    return { key: str(key), count: num(count) };
  });

function readPerson(v: unknown): PersonStats {
  const t = arr(v, 24);
  const media = nums(t[20], MEDIA_KEYS.length);
  const messages = num(t[1]);
  const laughs = num(t[8]);
  const median = t[11] === null ? null : real(t[11]);
  return {
    name: str(t[0]),
    messages,
    words: num(t[2]),
    chars: num(t[3]),
    avgWordsPerMessage: real(t[4]),
    media: Object.fromEntries(MEDIA_KEYS.map((k, i) => [k, media[i]])) as unknown as MediaCounts,
    deleted: num(t[5]),
    edited: num(t[6]),
    questions: num(t[7]),
    laughs,
    // Derivado: recalculado igual ao motor, para não depender de casas decimais no link.
    laughRate: messages ? laughs / messages : 0,
    emojis: num(t[9]),
    topEmojis: safeEmojis(countList(t[21], MAX_PERSON_EMOJIS)),
    topWords: [],
    conversationStarts: num(t[10]),
    medianReplyMinutes: median,
    byHour: nums(t[22], 24),
    byWeekday: nums(t[23], 7),
    activeDays: num(t[12]),
    firstMessageAt: ts(t[13]),
    lastMessageAt: ts(t[14]),
    longestStreakDays: num(t[15]),
    longestMessageWords: num(t[16]),
    longestMonologue: num(t[17]),
    nightMessages: num(t[18]),
    earlyMessages: num(t[19]),
  };
}

/** Projeção decodificada → `ChatStats` (com `topWords: []` em todo lugar). Lança `Shape` se a forma falhar. */
function unproject(v: unknown): ChatStats {
  const t = arr(v, 16);
  // Limites conferidos antes de expandir índices em nomes (cada nome volta inteiro nas invariantes).
  const people = upTo(t[5], MAX_PEOPLE).map(readPerson);
  const name = (i: unknown): string => {
    const p = people[num(i)];
    if (!p) throw new Shape();
    return p.name;
  };
  const range = arr(t[3], 3);
  const days = num(range[2]);
  if (days > MAX_RANGE_DAYS || ts(range[1]) - ts(range[0]) > MAX_RANGE_DAYS * 86_400_000) throw new Shape();
  const totals = nums(t[4], TOTAL_KEYS.length);
  const busiest = arr(t[10], 2);
  const streak = arr(t[11], 3);
  const silence = arr(t[12], 3);
  const events = nums(t[14], EVENT_KEYS.length);
  let pair: PairStats | undefined;
  if (t[15] !== null) {
    const p = arr(t[15], 6);
    const byPerson = (list: unknown, read: (v: unknown) => number = num): Count[] =>
      upTo(list, people.length).map((item) => {
        const [i, count] = arr(item, 2);
        return { key: name(i), count: read(count) };
      });
    pair = {
      starts: byPerson(p[0]),
      goodMorning: byPerson(p[1]),
      goodNight: byPerson(p[2]),
      loveWords: byPerson(p[3]),
      medianReplyMinutes: byPerson(p[4], real),
      longestCallOrSilenceHours: real(p[5]),
    };
  }
  if (t[2] !== 0 && t[2] !== 1) throw new Shape();
  const stats: ChatStats = {
    schemaVersion: 1,
    isGroup: t[2] === 1,
    range: { start: ts(range[0]), end: ts(range[1]), days },
    totals: Object.fromEntries(TOTAL_KEYS.map((k, i) => [k, totals[i]])) as unknown as ChatStats['totals'],
    people,
    byMonth: countList(t[6], MAX_RANGE_DAYS / 28 + 2),
    byWeekday: nums(t[7], 7),
    heatmap: arr(t[8], 7).map((row) => nums(row, 24)),
    topWords: [],
    topEmojis: safeEmojis(countList(t[9], MAX_CHAT_EMOJIS)),
    busiestDay: { date: str(busiest[0]), count: num(busiest[1]) },
    longestStreak: { start: str(streak[0]), end: str(streak[1]), days: num(streak[2]) },
    longestSilence: { start: ts(silence[0]), end: ts(silence[1]), hours: real(silence[2]) },
    replyPairs: upTo(t[13], MAX_REPLY_PAIRS).map((item) => {
      const [from, to, count] = arr(item, 3);
      return { from: name(from), to: name(to), count: num(count) };
    }),
    events: Object.fromEntries(EVENT_KEYS.map((k, i) => [k, events[i]])) as unknown as ChatStats['events'],
  };
  if (t[1] !== null) stats.title = str(t[1]);
  if (pair) stats.pair = pair;
  return stats;
}

// ---------------------------------------------------------------------------
// Compressão + base64url
// ---------------------------------------------------------------------------

async function readLimited(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      throw new LinkError('too_large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function transform(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
  limit: number,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // Erros de escrita aparecem também na leitura; aqui só evitam "unhandled rejection".
  writer.write(bytes as Uint8Array<ArrayBuffer>).catch(() => undefined);
  writer.close().catch(() => undefined);
  return readLimited(stream.readable, limit);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 (IEEE). Detecta corrupção acidental; **não** é assinatura nem protege contra quem forja o link. */
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const CRC_BYTES = 4;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(text) || text.length % 4 === 1) throw new LinkError('corrupted');
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  // Forma canônica: bits de sobra no último caractere também contam como corrupção.
  if (toBase64Url(out) !== text) throw new LinkError('corrupted');
  return out;
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------

/**
 * Gera o fragmento (sem `#`) do link de um relatório: `v1.<base64url>`.
 * Só `report.stats` é usado, pela projeção D1; troféus e perfis são recalculados na volta.
 * Lança `LinkError('too_large')` se o link passaria dos limites que `decodeReport` aceita.
 */
export async function encodeReport(report: Report): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(project(report.stats)));
  // Mesmos limites de `decodeReport`: nunca gera um link que a rota `/r` recusaria por tamanho.
  if (json.byteLength > MAX_JSON_BYTES) throw new LinkError('too_large');
  const compressed = await transform(json, new CompressionStream('deflate-raw'), Number.MAX_SAFE_INTEGER);
  const payload = new Uint8Array(CRC_BYTES + compressed.byteLength);
  new DataView(payload.buffer).setUint32(0, crc32(compressed));
  payload.set(compressed, CRC_BYTES);
  const fragment = PREFIX + toBase64Url(payload);
  if (fragment.length > MAX_HASH_CHARS) throw new LinkError('too_large');
  return fragment;
}

/**
 * Lê o fragmento de um link (com ou sem `#`) e devolve o relatório, recalculado sem palavras.
 * Lança sempre `LinkError` (`empty`, `unsupported_version`, `too_large`, `corrupted`, `invalid`).
 */
export async function decodeReport(hash: string): Promise<Report> {
  const fragment = hash.startsWith('#') ? hash.slice(1) : hash;
  if (fragment.trim() === '') throw new LinkError('empty');
  if (fragment.length > MAX_HASH_CHARS) throw new LinkError('too_large');
  const match = /^v(\d{1,6})\.(.*)$/s.exec(fragment);
  if (!match) throw new LinkError('corrupted');
  if (Number(match[1]) !== LINK_VERSION) throw new LinkError('unsupported_version');

  let parsed: unknown;
  try {
    const bytes = fromBase64Url(match[2]!);
    if (bytes.byteLength <= CRC_BYTES) throw new LinkError('corrupted');
    const compressed = bytes.subarray(CRC_BYTES);
    // Confere antes de descompactar: link corrompido nem chega ao DEFLATE.
    if (crc32(compressed) !== new DataView(bytes.buffer, bytes.byteOffset).getUint32(0)) {
      throw new LinkError('corrupted');
    }
    const json = await transform(compressed, new DecompressionStream('deflate-raw'), MAX_JSON_BYTES);
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json));
  } catch (cause) {
    if (cause instanceof LinkError) throw cause;
    throw new LinkError('corrupted', { cause });
  }
  // A versão dentro do JSON tem de bater com a do prefixo.
  if (!Array.isArray(parsed) || parsed[0] !== LINK_VERSION) throw new LinkError('invalid');

  let report: Report;
  try {
    report = buildReport(unproject(parsed));
  } catch (cause) {
    throw new LinkError('invalid', { cause });
  }
  if (!isReportShape(report) || checkReport(report).length > 0) throw new LinkError('invalid');
  return report;
}
