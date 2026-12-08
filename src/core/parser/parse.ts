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
  isStandaloneMarker,
  stripEdited,
} from './content.ts';
import { ParseError } from './errors.ts';
import { detectPlatform, matchHeader } from './header.ts';
import { classifySystem, isGroupNotice } from './system.ts';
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
/** Nome usado quando o contato só tem caracteres invisíveis (item 10 do ciclo 3). */
export const UNNAMED_CONTACT = 'Contato sem nome';

/**
 * Verbos de sistema no "autor" bruto de uma linha Android ("Ana promoveu Equipe" em "Ana promoveu Equipe:
 * Vendas a admin"). Só decide se vale tentar `classifySystem` na linha inteira.
 */
const SYSTEM_VERB_HINT =
  / (?:criou|mudou|alterou|apagou|removeu|adicionou|trocou|ativou|desativou|agora|n[ãa]o|tornou|promoveu|deixou|foi|entrou|saiu|fixou|desafixou|definiu|pediu)(?: |$)/;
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
  /** A 1ª linha é um marcador que substitui a mensagem inteira (apagada, mídia oculta…). */
  standalone: boolean;
  /**
   * iPhone: a linha ou o conteúdo começam com U+200E e o conteúdo não foi reconhecido como mídia nem
   * como sistema. Pode ser um aviso que ainda não conhecemos (ver `parseChat`, P8).
   */
  unknownSystem: boolean;
  /** iPhone: fala com U+200E que cita "deste grupo" (aviso do app se quem assina não for pessoa). */
  groupNotice?: boolean;
}

type Entry = { type: 'message'; draft: Draft } | { type: 'event'; events: SystemEvent[] };

function pluralLines(n: number): string {
  return n === 1 ? '1 linha' : `${n.toLocaleString('pt-BR')} linhas`;
}

/** Um evento por pessoa afetada ("adicionou Bia e Caio" → 2 eventos `added`). */
function eventsFrom(ts: number, raw: string, match: SystemMatch): SystemEvent[] {
  const make = (target?: string): SystemEvent => {
    const event: SystemEvent = { ts, kind: match.kind, raw };
    const actor = match.actor === undefined ? '' : cleanName(match.actor);
    const who = target === undefined ? '' : cleanName(target);
    if (actor !== '') event.actor = actor;
    if (who !== '') event.target = who;
    return event;
  };
  const targets = match.targets ?? [];
  return targets.length <= 1 ? [make(targets[0])] : targets.map(make);
}

function splitAuthor(rest: string): { author: string; content: string } | null {
  const i = rest.indexOf(': ');
  // i === 0: o nome tinha só invisíveis, já tirados do começo da linha (vira "Contato sem nome").
  if (i >= 0) return { author: rest.slice(0, i), content: rest.slice(i + 2) };
  if (rest.length > 1 && rest.endsWith(':')) return { author: rest.slice(0, -1), content: '' };
  return null;
}

/** Marcador provisório de contato sem nome (nunca sai do parser: vira "Contato sem nome…"). */
const UNNAMED_TOKEN = String.fromCharCode(0) + 'sem-nome:';

/** Nome normalizado para comparar (invisíveis, espaços duros e repetidos); atalho sem alocação. */
function normName(s: string): string {
  return hasSpecialChars(s) || s.includes('  ') ? cleanName(s) : s.trim();
}

/** `true` se o resto da linha tem estrutura de mensagem ("Nome: …") ou de evento conhecido. */
function looksLikeEntry(rest: string): boolean {
  const s = stripBidi(rest).trim();
  return s.indexOf(': ') > 0 || classifySystem(s) !== null || isEnglishSystemLine(s);
}

/**
 * Procura, no começo de `rest`, o MAIOR nome com ": " conhecido seguido de ": " (`colonAt`) ou, se não
 * houver, um seguido de espaço (`spaceAt`, candidato a linha de sistema). Só testa os prefixos que
 * terminam nesses separadores, até o tamanho do maior nome (+ folga para invisíveis): custo limitado
 * por linha, qualquer que seja o número de nomes.
 */
/** U+200E, U+200F, U+202A–U+202E, U+2066–U+2069 e U+FEFF (os mesmos de `stripBidi`). */
function isInvisibleCode(c: number): boolean {
  return (
    c === 0x200e ||
    c === 0x200f ||
    (c >= 0x202a && c <= 0x202e) ||
    (c >= 0x2066 && c <= 0x2069) ||
    c === 0xfeff
  );
}

function findColonName(
  rest: string,
  firstCut: number,
  maxName: number,
  known: ReadonlySet<string>,
): { colonAt: number; spaceAt: number } {
  let colonAt = -1;
  let spaceAt = -1;
  // O limite conta só caracteres visíveis: invisíveis (U+200F…) no meio do nome não encurtam a busca.
  const budget = maxName + 16;
  let visible = 0;
  const start = firstCut + 2;
  for (let i = 0; i < Math.min(start, rest.length); i++) if (!isInvisibleCode(rest.charCodeAt(i))) visible++;
  for (let i = start; i <= rest.length; i++) {
    if (visible > budget) break;
    const c = rest.charCodeAt(i);
    if (i < rest.length && !isInvisibleCode(c)) visible++;
    const colon = c === 58 && (i + 1 === rest.length || rest.charCodeAt(i + 1) === 32);
    if (!colon && c !== 32 && i !== rest.length) continue;
    if (!known.has(normName(rest.slice(0, i)))) continue;
    if (colon) colonAt = i;
    else if (c === 32) spaceAt = i;
  }
  return { colonAt, spaceAt: colonAt >= 0 ? -1 : spaceAt };
}

function finishMessage(d: Draft): Message {
  // O marcador de edição fica no fim da mensagem INTEIRA (depois das continuações).
  const { text, edited } = stripEdited(d.lines.join('\n'));
  // Marcador autônomo ("Mensagem apagada", "<Mídia oculta>") seguido de texto: é texto comum (item 5).
  let kind = d.kind;
  if (d.standalone) {
    const nl = text.indexOf('\n');
    if (nl >= 0 && !isBlank(text.slice(nl + 1))) kind = 'text';
  }
  return { ts: d.ts, author: d.author, kind, text: kind === 'text' ? text.trimEnd() : '', edited };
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
  /**
   * Linhas só válidas lidas como mm/dd (2º campo > 12) e com estrutura de mensagem ou evento ("Nome: …"
   * ou linha de sistema conhecida). "03/15/2026 10:00 - Keynote" numa agenda colada é texto e não conta.
   */
  let monthFirst = 0;
  for (let i = 0; i < total; i++) {
    if ((i & 255) === 0) report((i / total) * 0.6);
    const original = lines[i] ?? '';
    const special = hasSpecialChars(original);
    const header = matchHeader(clean(original, special), platform);
    if (header === null) continue;
    if (!header.ok) {
      if (header.reason === 'month_first' && looksLikeEntry(header.rest)) monthFirst++;
      continue;
    }
    const c0 = original.charCodeAt(0);
    const lineLrm = c0 === LRM || (c0 === BOM && original.charCodeAt(1) === LRM);
    heads.push({ i, ts: header.ts, rest: header.rest, special, lineLrm });
  }

  // mm/dd só por maioria (P7): as linhas inválidas em dd/mm (e válidas em mm/dd) precisam ser mais da
  // metade das linhas com cara de cabeçalho. Datas americanas dentro de uma mensagem continuam texto.
  if (monthFirst >= 2 && monthFirst > heads.length) {
    throw new ParseError('unsupported_language');
  }
  const firstHead = heads[0];
  if (firstHead === undefined) throw new ParseError('unsupported_format');

  let unrecognizedBefore = 0;
  for (let i = 0; i < firstHead.i; i++) if (!isBlank(lines[i] ?? '')) unrecognizedBefore++;
  if (unrecognizedBefore > heads.length) throw new ParseError('unsupported_format');

  // Android: quantas vezes cada "autor" bruto aparece (participante frequente não é linha de sistema).
  const rawAuthorCount = new Map<string, number>();
  // P9: nomes completos com ": " citados em eventos ("Ana adicionou Equipe: Vendas"), para separar o
  // autor certo em "Equipe: Vendas: oi". Índice pelo trecho antes do 1º ": " (o mesmo que `splitAuthor`
  // devolve como autor), sem repetição: a busca por cabeçalho é uma consulta ao `Map`.
  const colonNames = new Set<string>();
  const colonKeys = new Set<string>();
  let maxColonName = 0;
  const collectColonNames = (line: string): void => {
    if (!line.includes(': ')) return; // atalho: sem ": " não há nome com ": "
    const m = classifySystem(stripBidi(line));
    for (const raw of [m?.actor, ...(m?.targets ?? [])]) {
      if (raw === undefined) continue;
      const name = cleanName(raw);
      const cut = name.indexOf(': ');
      if (cut <= 0 || colonNames.has(name)) continue;
      colonNames.add(name);
      colonKeys.add(name.slice(0, cut));
      maxColonName = Math.max(maxColonName, raw.length);
    }
  };
  // Android: o "autor" bruto (antes do 1º ": ") é uma frase de sistema ("Ana adicionou Equipe") ou tem
  // verbo de sistema ("Ana promoveu Equipe")? Calculado uma vez por autor bruto.
  const systemPhrase = new Map<string, boolean>();
  const isSystemPhrase = (author: string): boolean => {
    let v = systemPhrase.get(author);
    if (v === undefined) {
      v = classifySystem(stripBidi(author)) !== null;
      systemPhrase.set(author, v);
    }
    return v;
  };
  const maybeSystem = new Map<string, boolean>();
  const authorMaybeSystem = (author: string): boolean => {
    let v = maybeSystem.get(author);
    if (v === undefined) {
      v = SYSTEM_VERB_HINT.test(author) || isSystemPhrase(author);
      maybeSystem.set(author, v);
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
      if (authorMaybeSystem(split.author)) collectColonNames(h.rest);
    } else if (h.lineLrm || split.content.charCodeAt(0) === LRM) {
      // iPhone: sistema assinado pelo grupo, "Grupo: ‎Ana adicionou Equipe: Vendas".
      collectColonNames(split.content);
    }
  }
  const frequentAuthor = (raw: string): boolean => {
    const n = rawAuthorCount.get(raw) ?? 0;
    return n >= 10 && n >= 0.02 * heads.length;
  };

  // ---- 2ª passada: mensagens e eventos ----
  const entries: Entry[] = [];
  const names = new Map<string, string>();
  let english = 0;
  let portuguese = 0;
  let lastRenamed: string | undefined;
  let createdName: string | undefined;

  /**
   * Nomes só com invisíveis (ex.: U+200F) recebem um marcador provisório, na ordem do arquivo. No fim,
   * cada um vira "Contato sem nome", "Contato sem nome 2"…, pulando rótulos que já são nome de alguém.
   */
  const unnamedTokens: string[] = [];
  const cleanAuthor = (raw: string): string => {
    let name = names.get(raw);
    if (name === undefined) {
      name = cleanName(raw);
      if (name === '') {
        name = `${UNNAMED_TOKEN}${unnamedTokens.length}`;
        unnamedTokens.push(name);
      }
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
    let events: SystemEvent[] | null = null;
    let draft: Draft | null = null;

    // P9: nome com ": " já conhecido no começo da linha. "Equipe: Vendas: oi" → autor "Equipe: Vendas";
    // "Equipe: Vendas saiu" → linha de sistema. Só olha linhas cujo 1º trecho é chave de algum nome, e só
    // os prefixos que terminam em ": " ou espaço até o tamanho do maior nome: consultas a um `Set`.
    if (split !== null && colonKeys.has(normName(split.author))) {
      const found = findColonName(rest, split.author.length, maxColonName, colonNames);
      if (found.colonAt >= 0) {
        split = { author: rest.slice(0, found.colonAt), content: rest.slice(found.colonAt + 2) };
      } else if (found.spaceAt >= 0) {
        const raw = stripBidi(rest).trim();
        const match = classifySystem(raw);
        if (match !== null) {
          portuguese++;
          events = pushEvents(ts, raw, match);
          split = null;
        }
      }
    }

    if (events !== null) {
      // Já é evento (nome com ": " seguido de verbo de sistema).
    } else if (split === null) {
      // Linha sem autor: sistema.
      const raw = stripBidi(rest).trim();
      const match = classifySystem(raw);
      if (match !== null) portuguese++;
      else if (isEnglishSystemLine(raw)) english++;
      events = pushEvents(ts, raw, match ?? { kind: 'other' });
    } else if (platform === 'android') {
      // "Ana fixou uma mensagem: …", "Ana promoveu Equipe: Vendas a admin": o "autor" bruto tem verbo de
      // sistema. Primeiro o modelo completo de `classifySystem` sobre a linha inteira (vale mesmo que a
      // linha se repita); só o recurso de olhar apenas o "autor" ("Zé que saiu: oi") exige que esse
      // "autor" não seja um participante frequente.
      if (authorMaybeSystem(split.author)) {
        const raw = stripBidi(rest).trim();
        const match =
          classifySystem(raw) ??
          (isSystemPhrase(split.author) && !frequentAuthor(split.author)
            ? classifySystem(stripBidi(split.author))
            : null);
        if (match !== null) {
          portuguese++;
          events = pushEvents(ts, raw, match);
        }
      }
    }

    if (events === null && split !== null) {
      const author = cleanAuthor(split.author);
      const contentLrm = split.content.charCodeAt(0) === LRM;
      const content = head.special ? stripBidi(split.content) : split.content;
      const first = stripEdited(content).text;
      const kind = classifyContent(first);

      // iPhone: linha de sistema assinada por uma pessoa ou pelo nome do grupo, marcada com U+200E.
      let groupNotice = false;
      if (platform === 'ios' && kind === 'text' && (head.lineLrm || contentLrm)) {
        // "… deste grupo …" não basta para tirar a fala de alguém: decide-se no fim, por quem assina.
        const sys = classifySystem(content, false);
        groupNotice = sys === null && isGroupNotice(content);
        if (sys !== null) {
          portuguese++;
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
          standalone: kind !== 'text' && isStandaloneMarker(first),
          unknownSystem: platform === 'ios' && (head.lineLrm || contentLrm) && kind === 'text',
          groupNotice,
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

  // iPhone (P8): linha com U+200E que o parser não conhece é FALA, salvo evidência de que quem assina é o
  // grupo: o nome bate com o título do nome do arquivo e esse nome não é de uma pessoa (nenhuma mensagem
  // comum, nunca ator/alvo de evento). Avisos conhecidos já viraram evento por `classifySystem`.
  const realAuthors = new Set<string>();
  const personNames = new Set<string>();
  for (const e of entries) {
    if (e.type === 'message') {
      if (!e.draft.unknownSystem) realAuthors.add(e.draft.author);
    } else {
      for (const ev of e.events) {
        if (ev.actor !== undefined) personNames.add(ev.actor);
        if (ev.target !== undefined) personNames.add(ev.target);
      }
    }
  }
  const fileTitle = titleFromFileName(options.sourceName);
  const signedByGroup = (author: string): boolean =>
    fileTitle !== undefined && author === fileTitle && !realAuthors.has(author) && !personNames.has(author);
  // Aviso "… deste grupo …" com U+200E: evento se quem assina é o nome do grupo (título do arquivo, nome
  // criado ou renomeado) ou não é pessoa — e, neste último caso, só se ainda sobrarem 2 participantes.
  const groupNames = new Set<string>();
  if (fileTitle !== undefined) groupNames.add(fileTitle);
  if (createdName !== undefined) groupNames.add(cleanName(createdName));
  if (lastRenamed !== undefined) groupNames.add(cleanName(lastRenamed));
  const notPerson = (author: string): boolean => !realAuthors.has(author) && !personNames.has(author);
  const noticeSigners = new Set<string>();
  for (const e of entries) {
    if (e.type === 'message' && e.draft.groupNotice && notPerson(e.draft.author))
      noticeSigners.add(e.draft.author);
  }
  const remaining = new Set(realAuthors);
  for (const e of entries) {
    if (e.type === 'message' && e.draft.unknownSystem && !noticeSigners.has(e.draft.author))
      remaining.add(e.draft.author);
  }
  const noticeIsEvent = (author: string): boolean =>
    groupNames.has(author) ? notPerson(author) : noticeSigners.has(author) && remaining.size >= 2;

  // Rótulos dos contatos sem nome (item 10 / E8): não colidem com nenhum nome visível da conversa.
  const labels = new Map<string, string>();
  if (unnamedTokens.length > 0) {
    const used = new Set<string>(personNames);
    for (const e of entries) if (e.type === 'message') used.add(e.draft.author);
    let n = 1;
    for (const token of unnamedTokens) {
      let label = n === 1 ? UNNAMED_CONTACT : `${UNNAMED_CONTACT} ${n}`;
      while (used.has(label)) {
        n++;
        label = `${UNNAMED_CONTACT} ${n}`;
      }
      labels.set(token, label);
      used.add(label);
      n++;
    }
  }

  const messages: Message[] = [];
  const events: SystemEvent[] = [];
  const counts = new Map<string, number>();
  for (const e of entries) {
    if (e.type === 'event') {
      for (const ev of e.events) {
        // Contato sem nome como ator/alvo (ex.: registro de chamada): troca o marcador pelo rótulo.
        if (ev.actor !== undefined) ev.actor = labels.get(ev.actor) ?? ev.actor;
        if (ev.target !== undefined) ev.target = labels.get(ev.target) ?? ev.target;
        events.push(ev);
      }
      continue;
    }
    const d = e.draft;
    if (d.unknownSystem && (signedByGroup(d.author) || (d.groupNotice === true && noticeIsEvent(d.author)))) {
      events.push({ ts: d.ts, kind: 'other', raw: d.lines.join('\n').trim() });
      continue;
    }
    const label = labels.get(d.author);
    if (label !== undefined) d.author = label;
    const message = finishMessage(d);
    // Idioma (P7): marcadores avaliados sobre a mensagem inteira, já reunida.
    if (message.kind !== 'text') portuguese++;
    else if (isEnglishMessageMarker(message.text)) english++;
    messages.push(message);
    counts.set(d.author, (counts.get(d.author) ?? 0) + 1);
  }

  // Idioma só por maioria (P7): ≥ 2 marcadores em inglês e mais da metade de todos os marcadores.
  if (english >= 2 && english > portuguese) throw new ParseError('unsupported_language');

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
