/**
 * Construtores de `ParsedChat` sintéticos para os testes do motor de estatísticas.
 * Só conversas inventadas, com nomes fictícios. Não é usado pelo app.
 */
import type { Message, MessageKind, ParsedChat, SystemEvent } from '../types.ts';

/** 'AAAA-MM-DD hh:mm[:ss]' (horário de parede) → timestamp UTC de parede. */
export function at(when: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/.exec(when);
  if (!match) throw new Error(`data de teste inválida: ${when}`);
  const [, y, mo, d, h, mi, s] = match;
  return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0));
}

/** Opções de uma mensagem de teste. */
export interface MsgOptions {
  kind?: MessageKind;
  edited?: boolean;
}

/** Mensagem de texto (ou do tipo `kind`, com texto vazio se não for texto). */
export function msg(author: string, when: string, text = 'oi', options: MsgOptions = {}): Message {
  const kind = options.kind ?? 'text';
  return { ts: at(when), author, kind, text: kind === 'text' ? text : '', edited: options.edited ?? false };
}

/** Mensagem de mídia/apagada. */
export function media(author: string, when: string, kind: Exclude<MessageKind, 'text'>): Message {
  return msg(author, when, '', { kind });
}

/** Evento de sistema. */
export function event(when: string, kind: SystemEvent['kind']): SystemEvent {
  return { ts: at(when), kind, raw: `evento ${kind}` };
}

/** Opções de uma conversa de teste. */
export interface ChatOptions {
  isGroup?: boolean;
  title?: string;
  events?: SystemEvent[];
}

/** Conversa sintética. `isGroup` padrão: mais de 2 autores. */
export function chat(messages: Message[], options: ChatOptions = {}): ParsedChat {
  const counts = new Map<string, number>();
  for (const m of messages) counts.set(m.author, (counts.get(m.author) ?? 0) + 1);
  const participants = [...counts.keys()].sort(
    (a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b, 'pt-BR'),
  );
  const result: ParsedChat = {
    platform: 'android',
    messages,
    events: options.events ?? [],
    participants,
    isGroup: options.isGroup ?? participants.length > 2,
    warnings: [],
  };
  if (options.title !== undefined) result.title = options.title;
  return result;
}

/** Gerador pseudoaleatório determinístico (mulberry32). Devolve números em [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const NAMES = [
  'Ana',
  'Bruno',
  'Carla',
  'Davi',
  'Elisa',
  'Fábio',
  'Gabi',
  'Hugo',
  'Íris',
  'João',
  'Léo',
  'Mel',
];
const PHRASES = [
  'bom dia gente',
  'kkkkkk que isso',
  'alguém vai no churrasco sábado?',
  'boa noite pessoal',
  'olha isso https://exemplo.com/foto?id=42',
  'te amo ❤️',
  'rsrs verdade',
  'hahaha não acredito 😂😂',
  'saudade de vocês 🥰',
  '👍🏽',
  'partiu praia 🏖️🇧🇷',
  'quem leva o violão?',
  'chegando em 10 minutos',
  'família reunida 👨‍👩‍👧 finalmente',
  'Ônibus atrasado DE NOVO 😤',
  '',
];
const KINDS: MessageKind[] = [
  'image',
  'video',
  'audio',
  'sticker',
  'gif',
  'document',
  'contact',
  'location',
  'poll',
  'deleted',
  'view_once',
  'media_other',
];

/** Opções do gerador de conversas aleatórias. */
export interface RandomChatOptions {
  seed: number;
  messages: number;
  people: number;
  /** Início (timestamp). Padrão: 2024-02-27 08:00 (atravessa o 29 de fevereiro). */
  start?: number;
}

/**
 * Conversa aleatória determinística (mesma semente → mesma conversa): intervalos de 0 s a ~2 dias
 * (com muitas mensagens no mesmo minuto), mídia de todos os tipos, editadas, emojis compostos e links.
 * Com `people === 2` gera uma dupla; com mais, um grupo com eventos de sistema.
 */
export function randomChat({
  seed,
  messages,
  people,
  start = at('2024-02-27 08:00'),
}: RandomChatOptions): ParsedChat {
  const rand = seededRandom(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
  const names = NAMES.slice(0, people);
  const list: Message[] = [];
  let ts = start;
  let author = names[0]!;
  for (let i = 0; i < messages; i++) {
    const r = rand();
    // 30% mesmo minuto/segundos, 55% minutos, 12% horas, 3% dias.
    if (r < 0.3) ts += Math.floor(rand() * 3) * 1000;
    else if (r < 0.85) ts += Math.floor(rand() * 30) * 60_000;
    else if (r < 0.97) ts += Math.floor(rand() * 10 * 60) * 60_000;
    else ts += Math.floor(rand() * 48 * 60) * 60_000;
    if (i < people) author = names[i]!;
    else if (rand() < 0.6) author = pick(names);
    const isMedia = rand() < 0.15;
    const kind: MessageKind = isMedia ? pick(KINDS) : 'text';
    const text = isMedia ? '' : pick(PHRASES);
    list.push({ ts, author, kind, text, edited: !isMedia && rand() < 0.05 });
  }
  const events: SystemEvent[] =
    people > 2
      ? [
          { ts: start, kind: 'created', raw: 'criou o grupo' },
          { ts: start, kind: 'added', raw: 'adicionou' },
          { ts: start + 1000, kind: 'joined', raw: 'entrou' },
          { ts: ts, kind: 'left', raw: 'saiu' },
        ]
      : [];
  return chat(list, { isGroup: people > 2, title: `Conversa ${seed}`, events });
}
