/*
 * Caracteres invisíveis que o WhatsApp coloca na exportação: marcas de direção (U+200E, U+200F),
 * embutimentos/isolamentos bidirecionais (U+202A–U+202E, U+2066–U+2069) e BOM (U+FEFF).
 * Os padrões são montados a partir de strings com escapes para o código-fonte não ter caracteres
 * invisíveis.
 */
const BIDI_CLASS = '\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF';
/** Espaços "duros": U+202F (antes do AM/PM) e U+00A0. */
const HARD_SPACE_CLASS = '\\u202F\\u00A0';

const BIDI_ALL = new RegExp(`[${BIDI_CLASS}]`, 'g');
const BIDI_LEADING = new RegExp(`^[${BIDI_CLASS}]+`);
const BIDI_AT_START = new RegExp(`^[${BIDI_CLASS}]`);
const HARD_SPACES = new RegExp(`[${HARD_SPACE_CLASS}]`, 'g');
const ANY_SPECIAL = new RegExp(`[${BIDI_CLASS}${HARD_SPACE_CLASS}]`);
const NOT_BLANK = new RegExp(`[^\\s${BIDI_CLASS}]`);

/** `true` se só há espaços e caracteres invisíveis (para no 1º caractere visível, sem copiar o texto). */
export function isBlank(s: string): boolean {
  return !NOT_BLANK.test(s);
}

/** `true` se a string tem algum caractere invisível ou espaço duro (atalho para não varrer à toa). */
export function hasSpecialChars(s: string): boolean {
  return ANY_SPECIAL.test(s);
}

/** Remove todos os caracteres de direção/BOM. */
export function stripBidi(s: string): string {
  return s.replace(BIDI_ALL, '');
}

/** Remove os caracteres de direção/BOM do começo. */
export function stripLeadingBidi(s: string): string {
  return s.replace(BIDI_LEADING, '');
}

/** `true` se a string começa com um caractere de direção (o iPhone marca assim sistema e mídia). */
export function startsWithBidi(s: string): boolean {
  return BIDI_AT_START.test(s);
}

/** Troca U+202F/U+00A0 por espaço comum. */
export function normalizeSpaces(s: string): string {
  return s.replace(HARD_SPACES, ' ');
}

/** Nome limpo: sem invisíveis, espaços normalizados, sem espaços repetidos e aparado. */
export function cleanName(s: string): string {
  return normalizeSpaces(stripBidi(s)).replace(/\s+/g, ' ').trim();
}
