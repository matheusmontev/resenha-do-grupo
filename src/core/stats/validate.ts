import type { MediaCounts, MessageKind, ParsedChat, SystemEventKind } from '../types.ts';

/** Campo de `MediaCounts` de cada tipo de mensagem de mídia (`null` = texto ou apagada). */
export const MEDIA_FIELD: Readonly<Record<MessageKind, keyof MediaCounts | null>> = {
  text: null,
  deleted: null,
  image: 'image',
  video: 'video',
  audio: 'audio',
  sticker: 'sticker',
  gif: 'gif',
  document: 'document',
  contact: 'other',
  location: 'other',
  poll: 'other',
  view_once: 'other',
  media_other: 'other',
};

/** Eventos que só existem em grupo (D2: com algum deles, `isGroup` é `true`). */
const GROUP_EVENTS: ReadonlySet<SystemEventKind> = new Set<SystemEventKind>([
  'created',
  'added',
  'removed',
  'renamed',
  'icon_changed',
  'description_changed',
  'admin_changed',
]);

/** Maior |timestamp| que `Date` aceita (±8,64e15 ms). */
const MAX_DATE_MS = 8.64e15;

/** Orientação que acompanha todo erro de entrada. */
const HINT = 'Tente exportar a conversa de novo pelo WhatsApp ("Exportar conversa", sem mídia).';

/** Valor legível numa mensagem de erro. */
const show = (value: unknown): string => (typeof value === 'string' ? JSON.stringify(value) : String(value));

/**
 * Confere que a conversa respeita o contrato de `ParsedChat` antes de calcular (E3). O parser já garante
 * tudo isto; aqui é defesa, para nunca devolver um `ChatStats` incoerente em silêncio. Lança `Error` em
 * pt-BR, com o problema e o que fazer, quando:
 * - uma mensagem tem `kind` desconhecido;
 * - `ts` não é finito ou está fora da faixa de `Date` (`|ts| > 8,64e15`);
 * - o autor está vazio ou só tem espaços;
 * - uma mensagem de texto não tem `text` em forma de texto;
 * - a conversa é a dois (`isGroup === false`) mas tem evento de sistema típico de grupo.
 *
 * O mínimo de 2 pessoas (D2) é conferido em `computeStats`, depois da contagem.
 */
export function validateChat(chat: ParsedChat): void {
  chat.messages.forEach((m, i) => {
    const where = `Mensagem ${i + 1}`;
    if (!Object.hasOwn(MEDIA_FIELD, m.kind)) {
      throw new Error(
        `${where} com tipo desconhecido (${show(m.kind)}); a conversa não pode ser lida. ${HINT}`,
      );
    }
    if (!Number.isFinite(m.ts) || Math.abs(m.ts) > MAX_DATE_MS) {
      throw new Error(`${where} com horário inválido (${show(m.ts)}); a conversa não pode ser lida. ${HINT}`);
    }
    if (typeof m.author !== 'string' || !m.author.trim()) {
      throw new Error(`${where} sem autor (${show(m.author)}); a conversa não pode ser lida. ${HINT}`);
    }
    if (m.kind === 'text' && typeof m.text !== 'string') {
      throw new Error(`${where} sem texto (${show(m.text)}); a conversa não pode ser lida. ${HINT}`);
    }
  });
  if (!chat.isGroup) {
    const groupEvent = chat.events.find((e) => GROUP_EVENTS.has(e.kind));
    if (groupEvent) {
      throw new Error(
        `A conversa foi marcada como conversa a dois, mas tem um evento de grupo (${show(groupEvent.kind)}). ${HINT}`,
      );
    }
  }
}
