import type {
  ExportPlatform,
  Message,
  MessageKind,
  ParsedChat,
  SystemEvent,
  SystemEventKind,
} from '../types.ts';
import {
  classifyContent,
  isCallRecord,
  isEnglishMessageMarker,
  isEnglishSystemLine,
  stripEdited,
} from './content.ts';
import { ParseError } from './errors.ts';
import { detectPlatform, matchHeader } from './header.ts';
import { classifySystem } from './system.ts';
import type { SystemMatch } from './system.ts';
import { cleanName, hasSpecialChars, isBlank, normalizeSpaces, stripBidi, stripLeadingBidi } from './text.ts';
import { titleFromFileName } from './title.ts';

/** Opções de `parseChat`. */
export interface ParseOptions {
  /** Nome do arquivo enviado (usado para o título). */
  sourceName?: string;
  /**
   * Progresso de 0 a 1: começa em 0, cresce e termina em 1 (no máximo ~102 chamadas).
   * Se o callback lançar exceção, ela é propagada e o `parseChat` para (não é engolida).
   */
  onProgress?: (fraction: number) => void;
  /** Avisos que vieram da leitura do arquivo (`readExport`), colocados no começo de `warnings`. */
  warnings?: readonly string[];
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

const LRM = 0x200e;
const BOM = 0xfeff;

/** Linha com data/hora válida (mensagem ou evento) e as linhas de continuação até a próxima. */
interface Head {
  /** Índice da linha no arquivo. */
  i: number;
  ts: number;
  /** Resto da linha depois da data/hora (já sem invisíveis no começo e com espaços normalizados). */
  rest: string;
  /** `rest` ou a linha original tinham invisíveis/espaços duros. */
  special: boolean;
  /** iPhone: a linha começa com U+200E antes do `[` (marca de sistema/mídia). */
  lineLrm: boolean;
}

/** Mensagem em construção (as linhas de continuação são juntadas no fim). */
interface Draft {
  ts: number;
  author: string;
  kind: MessageKind;
  lines: string[];
  /**
   * iPhone: a linha começou com U+200E antes do `[` e o conteúdo não foi reconhecido como mídia nem
   * como sistema. Pode ser uma linha de sistema que ainda não conhecemos (ver `parseChat`).
   */
  unknownSystem: boolean;
}

type Entry = { type: 'message'; draft: Draft } | { type: 'event'; events: SystemEvent[] };

function pluralLines(n: number): string {
  return n === 1 ? '1 linha' : `${n.toLocaleString('pt-BR')} linhas`;
}

/** Um evento por pessoa afetada ("adicionou Bia e Caio" → 2 eventos `added`). */
function eventsFrom(ts: number, raw: string, match: SystemMatch): SystemEvent[] {
  const make = (target?: string): SystemEvent => {
    const event: SystemEvent = { ts, kind: match.kind, raw };
    if (match.actor !== undefined && match.actor !== '') event.actor = cleanName(match.actor);
    if (target !== undefined && target !== '') event.target = cleanName(target);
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

function finishMessage(d: Draft): Message {
  // O marcador de edição fica no fim da mensagem INTEIRA (depois das continuações).
  const { text, edited } = stripEdited(d.lines.join('\n'));
  return {
    ts: d.ts,
    author: d.author,
    kind: d.kind,
    text: d.kind === 'text' ? text.trimEnd() : '',
    edited,
  };
}

function isSortedByTs(items: readonly { ts: number }[]): boolean {
  for (let i = 1; i < items.length; i++) {
    if ((items[i]?.ts ?? 0) < (items[i - 1]?.ts ?? 0)) return false;
  }
  return true;
}

/**
 * Lê o texto de uma exportação do WhatsApp (pt-BR, Android ou iPhone) e devolve a conversa estruturada.
 * Síncrona, pura e determinística. Lança `ParseError` (mensagem em pt-BR) quando não dá para usar o texto.
 *
 * Garantias: `messages` e `events` em ordem cronológica (ordenação estável por `ts`; empate mantém a
 * ordem do arquivo, e há aviso em `warnings` quando foi preciso reordenar).
 */
export function parseChat(text: string, options: ParseOptions = {}): ParsedChat {
  const { onProgress } = options;
  if (isBlank(text)) throw new ParseError('empty');

  const lines = text.split(/\r\n|\n|\r/);
  while (lines.length > 0 && isBlank(lines[lines.length - 1] ?? '')) lines.pop();
  const total = lines.length;

  // Progresso: no máximo uma chamada por ponto percentual (+ a inicial e a final).
  let nextReport = 0.01;
  const report = (fraction: number): void => {
    if (onProgress === undefined || fraction < nextReport) return;
    onProgress(fraction);
    nextReport = Math.floor(fraction * 100) / 100 + 0.01;
  };
  onProgress?.(0);

  const clean = (original: string, special: boolean): string =>
    special ? stripLeadingBidi(normalizeSpaces(original)) : original;

  // Plataforma: a da primeira linha com cabeçalho de data/hora válido.
  let platform: ExportPlatform | null = null;
  for (let i = 0; i < total && platform === null; i++) {
    const original = lines[i] ?? '';
    platform = detectPlatform(clean(original, hasSpecialChars(original)));
  }
  if (platform === null) throw new ParseError('unsupported_format');

  // ---- 1ª passada: cabeçalhos válidos e indícios de formato/idioma ----
  const heads: Head[] = [];
  /** Cabeçalhos que só são válidos lidos como mm/dd (mês > 12). */
  let monthFirst = 0;
  /** Cabeçalhos válidos com o 1º campo > 12 (só existem em dd/mm). */
  let dayAbove12 = 0;
  for (let i = 0; i < total; i++) {
    if ((i & 255) === 0) report((i / total) * 0.6);
    const original = lines[i] ?? '';
    const special = hasSpecialChars(original);
    const header = matchHeader(clean(original, special), platform);
    if (header === null) continue;
    if (!header.ok) {
      if (header.reason === 'month_first') monthFirst++;
      continue;
    }
    if (header.dayAbove12) dayAbove12++;
    const c0 = original.charCodeAt(0);
    const lineLrm = c0 === LRM || (c0 === BOM && original.charCodeAt(1) === LRM);
    heads.push({ i, ts: header.ts, rest: header.rest, special, lineLrm });
  }

  // Indício forte de mm/dd: vários cabeçalhos só válidos em mm/dd e nenhum só válido em dd/mm (P4).
  if (monthFirst >= 2 && dayAbove12 === 0 && monthFirst >= 0.02 * (heads.length + monthFirst)) {
    throw new ParseError('unsupported_language');
  }
  const firstHead = heads[0];
  if (firstHead === undefined) throw new ParseError('unsupported_format');

  let unrecognizedBefore = 0;
  for (let i = 0; i < firstHead.i; i++) if (!isBlank(lines[i] ?? '')) unrecognizedBefore++;
  if (unrecognizedBefore > heads.length) throw new ParseError('unsupported_format');

  // Android: quantas vezes cada "autor" bruto aparece (participante frequente não é linha de sistema).
  const rawAuthorCount = new Map<string, number>();
  // Nomes com ": " citados em linhas de sistema (ex.: "Ana adicionou Equipe: Vendas"), para separar o
  // autor certo em "Equipe: Vendas: oi".
  const colonNames: string[] = [];
  const collectColonNames = (line: string): void => {
    const m = classifySystem(stripBidi(line));
    for (const name of [m?.actor, ...(m?.targets ?? [])]) {
      if (name !== undefined && name.includes(': ')) colonNames.push(name);
    }
  };
  // Android: o "autor" bruto é uma frase de sistema ("Ana adicionou Equipe")? Guardado por autor.
  const systemPhrase = new Map<string, boolean>();
  const isSystemPhrase = (author: string): boolean => {
    let v = systemPhrase.get(author);
    if (v === undefined) {
      v = classifySystem(stripBidi(author)) !== null;
      systemPhrase.set(author, v);
    }
    return v;
  };
  for (const h of heads) {
    const split = splitAuthor(h.rest);
    if (split === null) {
      collectColonNames(h.rest);
    } else if (platform === 'android') {
      rawAuthorCount.set(split.author, (rawAuthorCount.get(split.author) ?? 0) + 1);
      // "Ana adicionou Equipe: Vendas" também tem ": " e cai aqui.
      if (isSystemPhrase(split.author)) collectColonNames(h.rest);
    }
  }
  colonNames.sort((a, b) => b.length - a.length);
  const frequentAuthor = (raw: string): boolean => {
    const n = rawAuthorCount.get(raw) ?? 0;
    return n >= 10 && n >= 0.02 * heads.length;
  };

  // ---- 2ª passada: mensagens e eventos ----
  const entries: Entry[] = [];
  const names = new Map<string, string>();
  /** iPhone: quem assina linhas de sistema que falam de OUTRA pessoa (sinal de ser o nome do grupo). */
  const groupSigners = new Set<string>();
  let english = 0;
  let portuguese = 0;
  let lastRenamed: string | undefined;
  let createdName: string | undefined;

  const cleanAuthor = (raw: string): string => {
    let name = names.get(raw);
    if (name === undefined) {
      name = cleanName(raw);
      names.set(raw, name);
    }
    return name;
  };

  const pushEvents = (ts: number, raw: string, match: SystemMatch): SystemEvent[] => {
    if (match.groupName !== undefined && match.groupName !== '') {
      if (match.kind === 'renamed') lastRenamed = match.groupName;
      else if (match.kind === 'created') createdName ??= match.groupName;
    }
    const events = eventsFrom(ts, raw, match);
    entries.push({ type: 'event', events });
    return events;
  };

  for (let h = 0; h < heads.length; h++) {
    const head = heads[h];
    if (head === undefined) continue;
    if ((h & 255) === 0) report(0.6 + (h / heads.length) * 0.4);
    const { ts, rest } = head;
    const end = heads[h + 1]?.i ?? total;

    let split = splitAuthor(rest);
    if (split !== null && colonNames.length > 0) {
      const named = colonNames.find((n) => rest.startsWith(`${n}: `) || rest === `${n}:`);
      if (named !== undefined) split = { author: named, content: rest.slice(named.length + 2) };
    }

    let events: SystemEvent[] | null = null;
    let draft: Draft | null = null;

    if (split === null) {
      // Linha sem autor: sistema.
      const raw = stripBidi(rest).trim();
      const match = classifySystem(raw);
      if (match !== null) portuguese++;
      else if (isEnglishSystemLine(raw)) english++;
      events = pushEvents(ts, raw, match ?? { kind: 'other' });
    } else if (platform === 'android') {
      // "Ana fixou uma mensagem: …", "Ana mudou a descrição do grupo para: …": o "autor" já é uma
      // frase de sistema. Vale o modelo completo de `classifySystem`, salvo participante frequente.
      if (isSystemPhrase(split.author) && !frequentAuthor(split.author)) {
        const raw = stripBidi(rest).trim();
        const match = classifySystem(raw) ?? classifySystem(stripBidi(split.author)) ?? { kind: 'other' };
        portuguese++;
        events = pushEvents(ts, raw, match);
      }
    }

    if (events === null && split !== null) {
      const author = cleanAuthor(split.author);
      const contentLrm = split.content.charCodeAt(0) === LRM;
      const content = head.special ? stripBidi(split.content) : split.content;
      const kind = classifyContent(stripEdited(content).text);
      if (kind !== 'text') portuguese++;
      else if (isEnglishMessageMarker(content)) english++;

      // iPhone: linha de sistema assinada por uma pessoa ou pelo nome do grupo, marcada com U+200E.
      if (platform === 'ios' && kind === 'text' && (head.lineLrm || contentLrm)) {
        const sys = classifySystem(content);
        if (sys !== null) {
          portuguese++;
          const about = [sys.actor, ...(sys.targets ?? [])].map((n) => (n === undefined ? '' : cleanName(n)));
          if (!about.includes(author)) groupSigners.add(author);
          events = pushEvents(ts, content.trim(), sys);
        } else if (isCallRecord(content)) {
          portuguese++;
          events = pushEvents(ts, content.trim(), { kind: 'other', actor: author });
        } else if (isEnglishSystemLine(content)) {
          english++;
        }
      }

      if (events === null) {
        draft = {
          ts,
          author,
          kind,
          lines: [content],
          unknownSystem: platform === 'ios' && head.lineLrm && kind === 'text',
        };
        entries.push({ type: 'message', draft });
      }
    }

    // Continuações: da mensagem (unidas por \n) ou do evento (descrição de grupo em várias linhas).
    if (end > head.i + 1) {
      const extra: string[] = [];
      for (let i = head.i + 1; i < end; i++) {
        const original = lines[i] ?? '';
        extra.push(hasSpecialChars(original) ? stripBidi(original) : original);
      }
      if (draft !== null) {
        for (const line of extra) draft.lines.push(line);
      } else if (events !== null) {
        const joined = extra.join('\n').trimEnd();
        if (joined.trim() !== '') for (const ev of events) ev.raw = `${ev.raw}\n${joined}`;
      }
    }
  }

  // Idioma: só recusa com evidência forte (P4).
  if (english > portuguese && english >= 2 && english >= 0.02 * heads.length) {
    throw new ParseError('unsupported_language');
  }

  // iPhone: linha com U+200E não reconhecida, de um "autor" sem nenhuma mensagem comum, vira evento
  // `other` só com evidência: o "autor" assina sistema sobre outras pessoas (é o nome do grupo), é o
  // título do arquivo, ou o texto começa com o nome de um participante / "Você".
  const realAuthors = new Set<string>();
  for (const e of entries) {
    if (e.type === 'message' && !e.draft.unknownSystem) realAuthors.add(e.draft.author);
  }
  const fileTitle = titleFromFileName(options.sourceName);
  const looksLikeSystemText = (s: string): boolean => {
    const t = s.trim();
    if (t.startsWith('Você ') || t.startsWith('você ')) return true;
    for (const name of realAuthors) if (t.startsWith(`${name} `)) return true;
    return false;
  };

  const messages: Message[] = [];
  const events: SystemEvent[] = [];
  const counts = new Map<string, number>();
  for (const e of entries) {
    if (e.type === 'event') {
      for (const ev of e.events) events.push(ev);
      continue;
    }
    const d = e.draft;
    if (d.unknownSystem && !realAuthors.has(d.author)) {
      const raw = d.lines.join('\n').trim();
      const isGroupName =
        groupSigners.has(d.author) ||
        d.author === fileTitle ||
        d.author === lastRenamed ||
        d.author === createdName;
      if (isGroupName || looksLikeSystemText(raw)) {
        events.push({ ts: d.ts, kind: 'other', raw });
        continue;
      }
    }
    messages.push(finishMessage(d));
    counts.set(d.author, (counts.get(d.author) ?? 0) + 1);
  }

  // Ordem cronológica (P1): ordenação estável; empate mantém a ordem do arquivo.
  const warnings: string[] = [...(options.warnings ?? [])];
  const messagesSorted = isSortedByTs(messages);
  const eventsSorted = isSortedByTs(events);
  if (!messagesSorted) messages.sort((a, b) => a.ts - b.ts);
  if (!eventsSorted) events.sort((a, b) => a.ts - b.ts);

  if (counts.size < 2) throw new ParseError('too_few_participants');

  const collator = new Intl.Collator('pt-BR');
  const participants = [...counts.keys()].sort(
    (a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || collator.compare(a, b),
  );
  const isGroup = participants.length > 2 || events.some((ev) => GROUP_EVENTS.has(ev.kind));

  if (unrecognizedBefore > 0) {
    const verb = unrecognizedBefore === 1 ? 'parecia' : 'pareciam';
    warnings.push(
      `Ignoramos ${pluralLines(unrecognizedBefore)} do começo do arquivo que não ${verb} mensagem.`,
    );
  }
  if (!messagesSorted || !eventsSorted) {
    warnings.push(
      'Algumas mensagens estavam fora de ordem no arquivo; colocamos tudo em ordem de data e hora.',
    );
  }

  const title = fileTitle ?? lastRenamed ?? createdName;
  onProgress?.(1);

  const chat: ParsedChat = { platform, messages, events, participants, isGroup, warnings };
  if (title !== undefined) chat.title = title;
  return chat;
}
