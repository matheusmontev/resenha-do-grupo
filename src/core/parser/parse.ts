import type {
  ExportPlatform,
  Message,
  MessageKind,
  ParsedChat,
  SystemEvent,
  SystemEventKind,
} from '../types.ts';
import { classifyContent, isCallRecord, isEnglishMarker, stripEdited } from './content.ts';
import { ParseError } from './errors.ts';
import { detectPlatform, matchHeader } from './header.ts';
import { classifySystem } from './system.ts';
import type { SystemMatch } from './system.ts';
import {
  cleanName,
  hasSpecialChars,
  isBlank,
  normalizeSpaces,
  startsWithBidi,
  stripBidi,
  stripLeadingBidi,
} from './text.ts';
import { titleFromFileName } from './title.ts';

/** Opções de `parseChat`. */
export interface ParseOptions {
  /** Nome do arquivo enviado (usado para o título). */
  sourceName?: string;
  /** Progresso de 0 a 1 (chamado no máximo ~100 vezes). */
  onProgress?: (fraction: number) => void;
}

/** Eventos que só acontecem em grupo (D2). */
const GROUP_EVENTS: ReadonlySet<SystemEventKind> = new Set([
  'created',
  'added',
  'removed',
  'renamed',
  'icon_changed',
  'description_changed',
  'admin_changed',
]);

/** Mensagem em construção (as linhas de continuação são juntadas no fim). */
interface Draft {
  ts: number;
  author: string;
  kind: MessageKind;
  lines: string[];
  edited: boolean;
  /**
   * iPhone: o conteúdo começou com marca de direção (U+200E) e não foi reconhecido como mídia nem
   * como sistema. Ver `parseChat` (nome do grupo como "autor").
   */
  bidiUnknown: boolean;
}

type Entry = { type: 'message'; draft: Draft } | { type: 'event'; event: SystemEvent };

function pluralLines(n: number): string {
  return n === 1 ? '1 linha' : `${n.toLocaleString('pt-BR')} linhas`;
}

/** Um evento por pessoa afetada ("adicionou Bia e Caio" → 2 eventos `added`). */
function eventsFrom(ts: number, raw: string, match: SystemMatch): SystemEvent[] {
  const make = (target?: string): SystemEvent => {
    const event: SystemEvent = { ts, kind: match.kind, raw };
    if (match.actor !== undefined && match.actor !== '') event.actor = match.actor;
    if (target !== undefined && target !== '') event.target = target;
    return event;
  };
  const targets = match.targets ?? [];
  return targets.length <= 1 ? [make(targets[0])] : targets.map(make);
}

function splitAuthor(rest: string): { author: string; content: string } | null {
  const i = rest.indexOf(': ');
  if (i > 0) return { author: rest.slice(0, i), content: rest.slice(i + 2) };
  if (rest.length > 1 && rest.endsWith(':')) return { author: rest.slice(0, -1), content: '' };
  return null;
}

/** Autor plausível: não vazio e sem aspas (aspas indicam nome de grupo numa linha de sistema). */
function plausibleAuthor(author: string): boolean {
  return author !== '' && author.length <= 120 && !/["“”]/.test(author);
}

/**
 * "Autor" com verbo de linha de sistema ("Ana mudou a descrição do grupo para: …"): se a linha inteira
 * for reconhecida como sistema, ela não é mensagem.
 */
const SYSTEM_VERB = / (?:mudou|alterou|adicionou|removeu|criou|apagou|entrou|saiu|agora é|não é mais)(?: |$)/;

function finishMessage(d: Draft): Message {
  const { text, edited } = stripEdited(d.lines.join('\n'));
  return {
    ts: d.ts,
    author: d.author,
    kind: d.kind,
    text: d.kind === 'text' ? text.trimEnd() : '',
    edited: d.edited || edited,
  };
}

/**
 * Lê o texto de uma exportação do WhatsApp (pt-BR, Android ou iPhone) e devolve a conversa estruturada.
 * Síncrona, pura e determinística. Lança `ParseError` (mensagem em pt-BR) quando não dá para usar o texto.
 */
export function parseChat(text: string, options: ParseOptions = {}): ParsedChat {
  const { onProgress } = options;
  if (isBlank(text)) throw new ParseError('empty');

  const lines = text.split(/\r\n|\n|\r/);
  while (lines.length > 0 && (lines[lines.length - 1] ?? '').trim() === '') lines.pop();
  const total = lines.length;

  // Plataforma: a da primeira linha com cabeçalho de data/hora reconhecível.
  let platform: ExportPlatform | null = null;
  for (let i = 0; i < total && platform === null; i++) {
    platform = detectPlatform(stripLeadingBidi(normalizeSpaces(lines[i] ?? '')));
  }
  if (platform === null) throw new ParseError('unsupported_format');

  const entries: Entry[] = [];
  /** iPhone: "autores" de linhas reconhecidas como sistema (pode ser o nome do grupo). */
  const systemSigners = new Set<string>();
  /** Autores se repetem muito: limpa cada nome bruto uma vez só. */
  const names = new Map<string, string>();
  let current: Draft | null = null;
  let afterEvent = false;
  let headerLines = 0;
  let monthFirst = 0;
  let english = 0;
  let portuguese = 0;
  let unrecognizedBefore = 0;
  let strayLines = 0;
  let lastRenamed: string | undefined;
  let createdName: string | undefined;

  const pushEvents = (ts: number, raw: string, match: SystemMatch): void => {
    if (match.groupName !== undefined && match.groupName !== '') {
      if (match.kind === 'renamed') lastRenamed = match.groupName;
      else if (match.kind === 'created') createdName ??= match.groupName;
    }
    for (const event of eventsFrom(ts, raw, match)) entries.push({ type: 'event', event });
    current = null;
    afterEvent = true;
  };

  const step = Math.max(1, Math.ceil(total / 100));
  onProgress?.(0);

  for (let i = 0; i < total; i++) {
    if (onProgress !== undefined && i > 0 && i % step === 0) onProgress(i / total);
    const original = lines[i] ?? '';
    // A maioria das linhas não tem invisíveis: só limpa quando precisa.
    const special = hasSpecialChars(original);
    const line = special ? stripLeadingBidi(normalizeSpaces(original)) : original;
    const header = matchHeader(line, platform);

    if (header === null || !header.ok) {
      if (header !== null && !header.ok && header.reason === 'month_first') monthFirst++;
      if (current !== null) {
        // Continuação da mensagem anterior.
        current.lines.push(special ? stripBidi(original) : original);
      } else if (line.trim() !== '') {
        if (entries.length === 0) unrecognizedBefore++;
        else if (afterEvent) strayLines++;
      }
      continue;
    }

    headerLines++;
    const { ts, rest } = header;
    const split = splitAuthor(rest);
    let author = '';
    if (split !== null) {
      const cached = names.get(split.author);
      author = cached ?? cleanName(split.author);
      if (cached === undefined) names.set(split.author, author);
    }

    const systemLike =
      split === null ||
      !plausibleAuthor(author) ||
      (SYSTEM_VERB.test(author) && classifySystem(stripBidi(rest)) !== null);
    if (systemLike) {
      // Linha sem autor: sistema (Android e algumas do iPhone).
      const raw = stripBidi(rest).trim();
      if (isEnglishMarker(raw)) english++;
      const match = classifySystem(raw);
      if (match !== null) portuguese++;
      pushEvents(ts, raw, match ?? { kind: 'other' });
      continue;
    }

    const bidi = special && startsWithBidi(split.content);
    const content = special ? stripBidi(split.content) : split.content;
    if (isEnglishMarker(content)) english++;

    const { text: firstLine, edited } = stripEdited(content);
    const kind = classifyContent(firstLine);
    if (kind !== 'text') portuguese++;

    if (kind === 'text' && bidi) {
      // O iPhone atribui linhas de sistema a uma pessoa (ou ao nome do grupo), com U+200E no começo.
      const sys = classifySystem(content);
      if (sys !== null || isCallRecord(content)) {
        portuguese++;
        systemSigners.add(author);
        pushEvents(ts, content.trim(), sys ?? { kind: 'other', actor: author });
        continue;
      }
    }

    current = { ts, author, kind, lines: [firstLine], edited, bidiUnknown: bidi && kind === 'text' };
    entries.push({ type: 'message', draft: current });
    afterEvent = false;
  }

  if (monthFirst > 0) throw new ParseError('unsupported_language');
  if (english > 0 && english > portuguese) throw new ParseError('unsupported_language');
  if (headerLines === 0 || unrecognizedBefore + strayLines > headerLines) {
    throw new ParseError('unsupported_format');
  }

  // iPhone: um "autor" que assina linhas de sistema e só tem mensagens com U+200E não reconhecidas é o
  // nome do grupo (linha de sistema que ainda não conhecemos). Essas linhas viram eventos `other`.
  const realAuthors = new Set<string>();
  for (const e of entries) {
    if (e.type === 'message' && !e.draft.bidiUnknown) realAuthors.add(e.draft.author);
  }

  const messages: Message[] = [];
  const events: SystemEvent[] = [];
  const counts = new Map<string, number>();
  for (const e of entries) {
    if (e.type === 'event') {
      events.push(e.event);
      continue;
    }
    const d = e.draft;
    if (d.bidiUnknown && systemSigners.has(d.author) && !realAuthors.has(d.author)) {
      events.push({ ts: d.ts, kind: 'other', raw: d.lines.join('\n').trim() });
      continue;
    }
    messages.push(finishMessage(d));
    counts.set(d.author, (counts.get(d.author) ?? 0) + 1);
  }

  if (counts.size < 2) throw new ParseError('too_few_participants');

  const collator = new Intl.Collator('pt-BR');
  const participants = [...counts.keys()].sort(
    (a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || collator.compare(a, b),
  );
  const isGroup = participants.length > 2 || events.some((ev) => GROUP_EVENTS.has(ev.kind));

  const warnings: string[] = [];
  if (unrecognizedBefore > 0) {
    const verb = unrecognizedBefore === 1 ? 'parecia' : 'pareciam';
    warnings.push(
      `Ignoramos ${pluralLines(unrecognizedBefore)} do começo do arquivo que não ${verb} mensagem.`,
    );
  }
  if (strayLines > 0) {
    const verb = strayLines === 1 ? 'parecia' : 'pareciam';
    const loose = strayLines === 1 ? 'solta' : 'soltas';
    warnings.push(
      `Ignoramos ${pluralLines(strayLines)} ${loose} que não ${verb} fazer parte de nenhuma mensagem.`,
    );
  }

  const title = titleFromFileName(options.sourceName) ?? lastRenamed ?? createdName;
  onProgress?.(1);

  const chat: ParsedChat = { platform, messages, events, participants, isGroup, warnings };
  if (title !== undefined) chat.title = title;
  return chat;
}
