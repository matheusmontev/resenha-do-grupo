/**
 * Extração de emojis do texto de uma mensagem.
 *
 * Cada ocorrência conta. Um emoji é uma **sequência de emoji** inteira (o que a pessoa vê como um desenho):
 * - bandeiras (par de indicadores regionais, `🇧🇷`) e bandeiras de subdivisão com tags (`🏴󠁧󠁢󠁳󠁣󠁴󠁿`);
 * - teclas (`1️⃣`, `#️⃣`);
 * - pictogramas com seletor de variação `U+FE0F`/`U+FE0E` e/ou tom de pele (`👍🏽`);
 * - sequências ZWJ (`👨‍👩‍👧`, `🧑🏽‍💻`, `❤️‍🔥`).
 *
 * Usamos uma expressão regular de sequências de emoji (propriedades Unicode do ES2018) em vez de
 * `Intl.Segmenter`: é mais rápida, não depende da versão do ICU (resultado igual em Node e em qualquer
 * navegador) e funciona em navegadores sem `Intl.Segmenter` (Firefox < 125). Um pré-filtro barato descarta
 * as mensagens sem nenhum candidato.
 *
 * Símbolos de texto que o Unicode marca como pictográficos mas que normalmente aparecem como texto
 * (`©`, `®`, `™`, `‼`, `↔`… abaixo de U+2600, sem `U+FE0F`) **não** contam.
 *
 * Chave do ranking: a sequência como veio, exceto que um emoji de 1 code point com ou sem `U+FE0F`/`U+FE0E`
 * vira a forma com `U+FE0F` (`❤` e `❤️` são o mesmo emoji) e teclas ganham o `U+FE0F` (`1⃣` → `1️⃣`).
 */

const PREFILTER_RE = /[\p{Extended_Pictographic}\p{Regional_Indicator}⃣]/u;

/** Partes de uma sequência de emoji. */
const MOD = '(?:\\p{Emoji_Modifier}|[\\ufe0f\\ufe0e])?';
const PICTO = `\\p{Extended_Pictographic}${MOD}`;
const EMOJI_RE = new RegExp(
  [
    '\\p{Regional_Indicator}{2}',
    '[#*0-9][\\ufe0f\\ufe0e]?\\u20e3',
    `${PICTO}(?:[\\u{e0020}-\\u{e007e}]+\\u{e007f})?(?:\\u200d${PICTO})*`,
  ].join('|'),
  'gu',
);

const EMOJI_PRESENTATION_RE = /\p{Emoji_Presentation}/u;
const VARIATION_RE = /[️︎]/g;

/** `true` se a sequência deve contar como emoji (exclui símbolos de texto como `©`, `™`). */
function isCountable(seq: string): boolean {
  const first = seq.codePointAt(0) ?? 0;
  if (seq.length > (first > 0xffff ? 2 : 1)) {
    // Mais de 1 code point: tecla, bandeira, tom de pele, ZWJ ou seletor de variação.
    // Só o seletor de texto (U+FE0E) sozinho num símbolo antigo não conta.
    return !(first < 0x2600 && seq.endsWith('︎') && [...seq].length === 2);
  }
  return first >= 0x2600 || EMOJI_PRESENTATION_RE.test(seq);
}

/** Chave canônica da sequência (ver topo do arquivo). */
function canonical(seq: string): string {
  const base = seq.replace(VARIATION_RE, '');
  if ([...base].length === 1) return EMOJI_PRESENTATION_RE.test(base) ? base : `${base}️`;
  if (base.length === 2 && base.endsWith('⃣')) return `${base[0]}️⃣`;
  return seq;
}

/** Emojis do texto, na ordem em que aparecem (chaves canônicas, com repetição). */
export function extractEmojis(text: string): string[] {
  if (!PREFILTER_RE.test(text)) return [];
  const found: string[] = [];
  for (const match of text.matchAll(EMOJI_RE)) {
    const seq = match[0];
    if (isCountable(seq)) found.push(canonical(seq));
  }
  return found;
}
