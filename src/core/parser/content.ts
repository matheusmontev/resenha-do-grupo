import type { MessageKind } from '../types.ts';

/*
 * Classificação do conteúdo de uma mensagem de pessoa a partir da 1ª linha (já sem caracteres de
 * direção e com espaços normalizados). Todos os padrões são ancorados e sem quantificadores aninhados.
 * Os marcadores precisam ser a linha INTEIRA ("Mensagem apagada sem querer" é texto), para não apagar
 * texto de verdade.
 */

/**
 * Marcadores de mensagem editada (Android: `<Mensagem editada>`; iPhone: `<Esta mensagem foi editada>`),
 * com ou sem ponto. Ficam no FIM da mensagem inteira (depois das linhas de continuação).
 */
const EDITED_TAGS: ReadonlySet<string> = new Set([
  '<Mensagem editada>',
  '<Mensagem editada.>',
  '<Esta mensagem foi editada>',
  '<Esta mensagem foi editada.>',
]);

/** Android sem mídia: tipo desconhecido. */
const HIDDEN_ANDROID = /^<(?:Mídia oculta|Arquivo de mídia oculto|Mídia omitida)>$/;

/** iPhone sem mídia: "imagem ocultada", "vídeo omitido", "figurinha omitida"… (frase exata). */
const HIDDEN_IOS =
  /^(imagem|foto|v[íi]deo|[áa]udio|figurinha|gif|documento|cart[ãa]o (?:de|do) contato|contato) (?:ocultad[oa]|omitid[oa])\.?$/i;

/**
 * Documento no iPhone vem com o nome do arquivo (e páginas) antes: "Contas.pdf • 3 páginas documento
 * omitido". Exige nome com extensão; "Cadê o documento omitido" é texto.
 */
const HIDDEN_DOCUMENT_NAMED =
  /^[^\s•][^•]*\.[A-Za-z0-9]{1,10}(?: • \d+ p[áa]ginas?)? documento (?:ocultado|omitido)\.?$/i;

/**
 * Exportação com mídia (Android): `IMG-20261207-WA0001.jpg (arquivo anexado)`. O nome precisa ter
 * extensão (até 10 caracteres) ou não ter espaços; "o arquivo (arquivo anexado)" é texto.
 */
const ATTACHED_ANDROID = /^(\S+|.+\.[A-Za-z0-9]{1,10}) \(arquivo anexado\)$/;

/** Exportação com mídia (iPhone): `<anexado: 00000012-PHOTO-2026-12-07-14-05-33.jpg>`, às vezes com prefixo. */
const ATTACHED_IOS = /<anexado: ([^<>]+)>$/;

const DELETED = /^(?:Mensagem apagada|Esta mensagem foi apagada|Você apagou esta mensagem)\.?$/;

/** Localização: link do mapa ou aviso de localização em tempo real (frase exata). */
const LOCATION =
  /^(?:[Ll]ocaliza[çc][ãa]o(?: em tempo real)?: https?:\/\/\S+|Localiza[çc][ãa]o em tempo real(?: compartilhada| encerrada)?\.?)$/;

/** Enquete: `ENQUETE:` em maiúsculas, sozinho na 1ª linha (as opções vêm nas linhas seguintes). */
const POLL = /^ENQUETE:\s*$/;

/** Visualização única: marcador entre `<…>` ou frase curta ("foto de visualização única omitida"). */
const VIEW_ONCE_TAG = /^<[^<>\n]{0,40}visualiza[çc][ãa]o [úu]nica[^<>\n]{0,40}>$/i;
const VIEW_ONCE_PHRASE =
  /^(?:(?:foto|imagem|v[íi]deo|m[íi]dia|[áa]udio|mensagem) )?(?:de )?visualiza[çc][ãa]o [úu]nica(?: (?:ocultad[oa]|omitid[oa]))?\.?$/i;

/**
 * Marcadores de exportação em inglês, só quando são o corpo INTEIRO da mensagem (citar "<Media omitted>"
 * no meio de uma frase não conta).
 */
const ENGLISH_MESSAGE =
  /^(?:<Media omitted>|(?:image|video|audio|sticker|GIF|document|Contact card) omitted|This message was deleted\.?|You deleted this message\.?|Missed (?:voice|video) call|POLL:|location: https?:\/\/\S+|\S+ \(file attached\)|(?:.+ )?<attached: [^<>]+>|.*<This message was edited>)$/;

/** Palavras que todo marcador de `ENGLISH_MESSAGE` contém (atalho barato antes da regex completa). */
const ENGLISH_HINT = /omitted|deleted|attached|edited>|call|POLL:|location:/;

/** Linhas de sistema em inglês (linha sem autor, ou corpo com U+200E no iPhone). */
const ENGLISH_SYSTEM =
  /^(?:Messages and calls are end-to-end encrypted\b.*|.+ joined using this group's invite link\.?|.+ (?:added|removed) .+|.+ left\.?|.+ created group .+|.+ changed (?:the subject|this group's icon|the group description|their phone number)\b.*|.+ security code with .+ changed\b.*|Your security code with .+ changed\b.*)$/;

/** Chamadas perdidas/feitas (iPhone as atribui a uma pessoa): viram evento `other`, não mensagem. */
const CALL = /^Chamada (?:de voz|de vídeo|em grupo)(?: perdida| recusada| não atendida)?\.?$/i;

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'heic', 'heif', 'bmp', 'tif', 'tiff']);
const VIDEO_EXT = new Set(['mp4', 'mov', '3gp', 'mkv', 'avi', 'webm', 'm4v']);
const AUDIO_EXT = new Set(['opus', 'ogg', 'oga', 'm4a', 'mp3', 'aac', 'amr', 'wav']);

/** Tipo de mídia pelo nome do arquivo anexado (prefixos do WhatsApp e extensão). */
export function kindFromFileName(name: string): MessageKind {
  const upper = name.toUpperCase();
  const base = upper.slice(upper.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
  // Tokens do próprio WhatsApp (STK-…, …-STICKER-…, …-GIF-…) e extensão. "meu-sticker.jpg" é imagem:
  // a palavra só vale como token do WhatsApp, não em qualquer lugar do nome.
  if (ext === 'webp' || base.startsWith('STK-') || base.includes('-STICKER-')) return 'sticker';
  if (ext === 'gif' || base.includes('-GIF-') || base.endsWith('-GIF.MP4')) return 'gif';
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

/** Separa o marcador de edição do fim do texto: `{ text: sem o marcador, edited }`. */
export function stripEdited(text: string): { text: string; edited: boolean } {
  // Sem regex: o marcador fecha a mensagem, então basta olhar o último "<…>".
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
  if (s.includes('documento o') && HIDDEN_DOCUMENT_NAMED.test(s)) return 'document';
  if (DELETED.test(s)) return 'deleted';
  if (LOCATION.test(s)) return 'location';
  if (POLL.test(s)) return 'poll';
  if (VIEW_ONCE_PHRASE.test(s)) return 'view_once';
  return 'text';
}

/** Marcadores em inglês que admitem linhas depois (opções da enquete, legenda do anexo). */
const ENGLISH_STRUCTURAL = /^(?:POLL:|\S+ \(file attached\)|(?:.+ )?<attached: [^<>]+>)$/;

/**
 * `true` se a mensagem (corpo já reunido, com as continuações) é um marcador de exportação em inglês: o
 * corpo inteiro é o marcador, ou a 1ª linha é um marcador que admite continuação (enquete, anexo).
 */
export function isEnglishMessageMarker(body: string): boolean {
  const s = body.trim();
  // Atalho barato antes da regex: todo marcador em inglês tem uma destas palavras.
  if (s.length > 600 || !ENGLISH_HINT.test(s)) return false;
  const nl = s.indexOf(String.fromCharCode(10));
  if (nl < 0) return ENGLISH_MESSAGE.test(s);
  return ENGLISH_STRUCTURAL.test(s.slice(0, nl).trim());
}

/**
 * `true` se a 1ª linha é um marcador que, sozinho, substitui a mensagem inteira (apagada, mídia oculta,
 * visualização única). Com texto nas linhas seguintes, a mensagem é texto comum (item 5 do ciclo 3).
 */
export function isStandaloneMarker(first: string): boolean {
  const s = first.trim();
  return (
    DELETED.test(s) ||
    HIDDEN_ANDROID.test(s) ||
    HIDDEN_IOS.test(s) ||
    (s.includes('documento o') && HIDDEN_DOCUMENT_NAMED.test(s)) ||
    VIEW_ONCE_TAG.test(s) ||
    VIEW_ONCE_PHRASE.test(s)
  );
}

/** `true` se a linha de sistema está em inglês. */
export function isEnglishSystemLine(raw: string): boolean {
  const s = raw.trim();
  return s.length <= 600 && ENGLISH_SYSTEM.test(s);
}

/** `true` se o conteúdo é um registro de chamada (vira evento de sistema `other`). */
export function isCallRecord(content: string): boolean {
  return CALL.test(content.trim());
}
