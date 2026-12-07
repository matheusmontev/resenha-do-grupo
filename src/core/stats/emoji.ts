/**
 * Extração de emojis do texto de uma mensagem.
 *
 * Cada ocorrência conta. Um emoji é uma **sequência de emoji** inteira (o que a pessoa vê como um desenho):
 * - bandeiras (par de indicadores regionais, como a do Brasil) e bandeiras de subdivisão com tags;
 * - teclas (dígito, `#` ou `*` + `U+FE0F` + `U+20E3`);
 * - pictogramas com seletor de variação `U+FE0F`/`U+FE0E` e/ou tom de pele;
 * - sequências ZWJ (família, profissões com tom de pele, coração em chamas…).
 *
 * Usamos uma expressão regular de sequências de emoji (propriedades Unicode do ES2018) em vez de
 * `Intl.Segmenter`: é mais rápida, não depende da versão do ICU (resultado igual em Node e em qualquer
 * navegador) e funciona em navegadores sem `Intl.Segmenter` (Firefox < 125). Um pré-filtro barato descarta
 * as mensagens sem nenhum candidato.
 *
 * Símbolos de texto que o Unicode marca como pictográficos mas que normalmente aparecem como texto
 * (copyright, marca registrada, "TM", setas… abaixo de U+2600, sem `U+FE0F`) **não** contam.
 *
 * Chave do ranking: a sequência como veio, exceto que um emoji de 1 code point com ou sem `U+FE0F`/`U+FE0E`
 * vira a forma com `U+FE0F` (o coração com e sem `U+FE0F` é o mesmo emoji) e teclas ganham o `U+FE0F`.
 */

const PREFILTER_RE = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{20e3}]/u;

/** Partes de uma sequência de emoji (fonte de `RegExp` com a flag `u`). */
const VS = '[\\u{fe0f}\\u{fe0e}]';
const MOD = `(?:\\p{Emoji_Modifier}|${VS})?`;
const PICTO = `\\p{Extended_Pictographic}${MOD}`;
const TAGS = '(?:[\\u{e0020}-\\u{e007e}]+\\u{e007f})?';
const EMOJI_RE = new RegExp(
  ['\\p{Regional_Indicator}{2}', `[#*0-9]${VS}?\\u{20e3}`, `${PICTO}${TAGS}(?:\\u{200d}${PICTO})*`].join('|'),
  'gu',
);

const EMOJI_PRESENTATION_RE = /\p{Emoji_Presentation}/u;
const VARIATION_RE = /[\u{fe0f}\u{fe0e}]/gu;
const FE0F = '\u{fe0f}';
const FE0E = '\u{fe0e}';
const KEYCAP = '\u{20e3}';

/** `true` se a sequência deve contar como emoji (exclui símbolos de texto como copyright e "TM"). */
function isCountable(seq: string): boolean {
  const first = seq.codePointAt(0) ?? 0;
  const codePoints = [...seq].length;
  if (codePoints > 1) {
    // Tecla, bandeira, tom de pele, ZWJ ou seletor de variação: conta, exceto símbolo antigo + U+FE0E
    // (seletor de "apresentação de texto").
    return !(first < 0x2600 && codePoints === 2 && seq.endsWith(FE0E));
  }
  return first >= 0x2600 || EMOJI_PRESENTATION_RE.test(seq);
}

/** Chave canônica da sequência (ver topo do arquivo). */
function canonical(seq: string): string {
  const base = seq.replace(VARIATION_RE, '');
  if ([...base].length === 1) return EMOJI_PRESENTATION_RE.test(base) ? base : base + FE0F;
  if (base.length === 2 && base.endsWith(KEYCAP)) return base.charAt(0) + FE0F + KEYCAP;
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
