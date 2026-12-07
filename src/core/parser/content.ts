import type { MessageKind } from '../types.ts';

/*
 * Classificação do conteúdo de uma mensagem de pessoa a partir da 1ª linha (já sem caracteres de
 * direção e com espaços normalizados). Todos os padrões são ancorados e sem quantificadores aninhados.
 */

/** Marcadores de mensagem editada (Android: `<Mensagem editada>`; iPhone: `<Esta mensagem foi editada>`). */
const EDITED_TAGS: ReadonlySet<string> = new Set([
  '<Mensagem editada>',
  '<Mensagem editada.>',
  '<Esta mensagem foi editada>',
  '<Esta mensagem foi editada.>',
]);

/** Android sem mídia: tipo desconhecido. */
const HIDDEN_ANDROID = /^<(?:Mídia oculta|Arquivo de mídia oculto|Mídia omitida)>$/i;

/** iPhone sem mídia: "imagem ocultada", "vídeo omitido", "figurinha omitida"… */
const HIDDEN_IOS =
  /^(imagem|foto|v[íi]deo|[áa]udio|figurinha|gif|documento|cart[ãa]o (?:de|do) contato|contato) (?:ocultad[oa]|omitid[oa])\.?$/i;

/** Documento no iPhone pode vir com nome e páginas antes: "Contas.pdf • 3 páginas documento omitido". */
const HIDDEN_DOCUMENT_SUFFIX = /\sdocumento (?:ocultado|omitido)\.?$/i;

/** Exportação com mídia (Android): `IMG-20261207-WA0001.jpg (arquivo anexado)`. */
const ATTACHED_ANDROID = /^(.+\.[A-Za-z0-9]{1,5}) \(arquivo anexado\)$/;

/** Exportação com mídia (iPhone): `<anexado: 00000012-PHOTO-2026-12-07-14-05-33.jpg>`, às vezes com prefixo. */
const ATTACHED_IOS = /<anexado: ([^<>]+)>$/;

const DELETED = /^(?:Mensagem apagada|Esta mensagem foi apagada|Você apagou esta mensagem)\b[^\n]{0,80}$/i;

const LOCATION = /^Localiza[çc][ãa]o(?: em tempo real)?(?::| compartilhada| ao vivo)/i;

const POLL = /^ENQUETE:/i;

/** Visualização única: marcador entre `<…>` ou frase curta ("foto de visualização única omitida"). */
const VIEW_ONCE_TAG = /^<[^<>\n]{0,40}visualiza[çc][ãa]o [úu]nica[^<>\n]{0,40}>$/i;
const VIEW_ONCE_PHRASE =
  /^(?:(?:foto|imagem|v[íi]deo|m[íi]dia|[áa]udio|mensagem) )?(?:de )?visualiza[çc][ãa]o [úu]nica(?: (?:ocultad[oa]|omitid[oa]))?\.?$/i;

/** Marcadores típicos de exportação em inglês (o app ainda não entende essas exportações). */
const ENGLISH_MARKERS =
  /^<Media omitted>$|^(?:image|video|audio|sticker|GIF|document|Contact card) omitted$|^This message was deleted\.?$|^You deleted this message\.?$|<This message was edited>$|Messages and calls are end-to-end encrypted|joined using this group's invite link|^Missed (?:voice|video) call$/;

/** Chamadas perdidas/feitas (iPhone as atribui a uma pessoa): viram evento `other`, não mensagem. */
const CALL = /^Chamada (?:de voz|de vídeo|em grupo)(?: perdida| recusada| não atendida)?\.?$/i;

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'heic', 'heif', 'bmp', 'tif', 'tiff']);
const VIDEO_EXT = new Set(['mp4', 'mov', '3gp', 'mkv', 'avi', 'webm', 'm4v']);
const AUDIO_EXT = new Set(['opus', 'ogg', 'oga', 'm4a', 'mp3', 'aac', 'amr', 'wav']);

/** Tipo de mídia pelo nome do arquivo anexado (prefixos do WhatsApp e extensão). */
export function kindFromFileName(name: string): MessageKind {
  const upper = name.toUpperCase();
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
  if (ext === 'webp' || upper.includes('STK-') || upper.includes('STICKER')) return 'sticker';
  if (ext === 'gif' || upper.includes('-GIF-') || upper.startsWith('GIF-')) return 'gif';
  if (ext === 'vcf') return 'contact';
  if (IMAGE_EXT.has(ext)) return 'image';
  if (VIDEO_EXT.has(ext)) return 'video';
  if (AUDIO_EXT.has(ext)) return 'audio';
  return 'document';
}

function kindFromHiddenWord(word: string): MessageKind {
  const w = word.toLowerCase();
  if (w === 'imagem' || w === 'foto') return 'image';
  if (w.startsWith('v')) return 'video';
  if (w === 'áudio' || w === 'audio') return 'audio';
  if (w === 'figurinha') return 'sticker';
  if (w === 'gif') return 'gif';
  if (w === 'documento') return 'document';
  return 'contact';
}

/** Separa o marcador de edição: `{ text: sem o marcador, edited }`. */
export function stripEdited(text: string): { text: string; edited: boolean } {
  // Sem regex: o marcador sempre fecha a mensagem, então basta olhar o último "<…>".
  const trimmed = text.trimEnd();
  if (!trimmed.endsWith('>')) return { text, edited: false };
  const open = trimmed.lastIndexOf('<');
  if (open < 0 || !EDITED_TAGS.has(trimmed.slice(open))) return { text, edited: false };
  return { text: trimmed.slice(0, open).trimEnd(), edited: true };
}

/** Tipo da mensagem pela 1ª linha do conteúdo (sem o marcador de edição). */
export function classifyContent(first: string): MessageKind {
  const s = first.trim();
  if (s === '') return 'text';
  const c = s.charCodeAt(0);
  if (c === 60 /* < */) {
    if (HIDDEN_ANDROID.test(s)) return 'media_other';
    const attached = ATTACHED_IOS.exec(s);
    if (attached?.[1] !== undefined) return kindFromFileName(attached[1].trim());
    if (VIEW_ONCE_TAG.test(s)) return 'view_once';
    return 'text';
  }
  if (s.endsWith('(arquivo anexado)')) {
    const m = ATTACHED_ANDROID.exec(s);
    if (m?.[1] !== undefined) return kindFromFileName(m[1]);
  }
  if (s.endsWith('>')) {
    const attached = ATTACHED_IOS.exec(s);
    if (attached?.[1] !== undefined) return kindFromFileName(attached[1].trim());
  }
  const hidden = HIDDEN_IOS.exec(s);
  if (hidden?.[1] !== undefined) return kindFromHiddenWord(hidden[1]);
  if (HIDDEN_DOCUMENT_SUFFIX.test(s)) return 'document';
  if (DELETED.test(s)) return 'deleted';
  if (LOCATION.test(s)) return 'location';
  if (POLL.test(s)) return 'poll';
  if (VIEW_ONCE_PHRASE.test(s)) return 'view_once';
  return 'text';
}

/** `true` se a linha tem um marcador típico de exportação em inglês. */
export function isEnglishMarker(content: string): boolean {
  return ENGLISH_MARKERS.test(content);
}

/** `true` se o conteúdo é um registro de chamada (vira evento de sistema `other`). */
export function isCallRecord(content: string): boolean {
  return CALL.test(content.trim());
}
