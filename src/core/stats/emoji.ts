/**
 * Extração de emojis do texto de uma mensagem.
 *
 * Cada ocorrência conta. Um emoji é uma **sequência de emoji** inteira (o que a pessoa vê como um desenho):
 * - bandeiras (par de indicadores regionais, como a do Brasil) e as 3 bandeiras de subdivisão com tags
 *   (Inglaterra, Escócia e País de Gales);
 * - teclas (dígito, `#` ou `*` + `U+20E3`, com ou sem `U+FE0F`);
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
 * **Chave canônica (E1)** — a mesma figura sempre vira a mesma chave, e nada invisível além do necessário
 * vai para o ranking (e para o link, decisão 19):
 * - cada componente (as partes separadas por ZWJ) perde os seletores `U+FE0E`/`U+FE0F`;
 * - componente com tom de pele: base + tom (sem `U+FE0F`);
 * - componente sem tom cuja base não tem apresentação de emoji por padrão (ex.: coração, bandeira branca,
 *   "V" de vitória): base + `U+FE0F`;
 * - tecla: base + `U+FE0F` + `U+20E3`;
 * - tags (`U+E0020`–`U+E007F`) só ficam nas 3 bandeiras válidas; qualquer outra sequência de tags é
 *   descartada da chave (a figura base continua contando).
 *
 * - sequência ZWJ com mais de 4 componentes (E7) não é um emoji único: cada componente vira uma ocorrência
 *   separada; nenhuma chave tem mais de 3 ZWJ.
 *
 * Exemplos: coração com e sem `U+FE0F` → mesma chave; bandeira arco-íris com e sem `U+FE0F` → mesma chave;
 * "V" com tom de pele, com e sem `U+FE0F` → mesma chave, com o tom; família de 4 → 1 chave; 50 rostos
 * unidos por ZWJ → 50 ocorrências de 1 rosto.
 */

const PREFILTER_RE = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{20e3}]/u;

/** Partes de uma sequência de emoji (fonte de `RegExp` com a flag `u`). */
const VS = '[\\u{fe0f}\\u{fe0e}]';
/** Seletor e/ou tom de pele, nessa ordem (ex.: "V" + `U+FE0F` + tom). */
const MOD = `${VS}?\\p{Emoji_Modifier}?`;
const PICTO = `\\p{Extended_Pictographic}${MOD}`;
const TAGS = '(?:[\\u{e0020}-\\u{e007e}]+\\u{e007f})?';
const EMOJI_RE = new RegExp(
  [
    '\\p{Regional_Indicator}{2}',
    `[#*0-9]${VS}?\\u{20e3}`,
    `${PICTO}${TAGS}(?:\\u{200d}${PICTO}${TAGS})*`,
  ].join('|'),
  'gu',
);

const EMOJI_PRESENTATION_RE = /\p{Emoji_Presentation}/u;
const MODIFIER_RE = /\p{Emoji_Modifier}/u;
const VARIATION_RE = /[\u{fe0f}\u{fe0e}]/gu;
const TAG_RE = /[\u{e0020}-\u{e007f}]/gu;
const FE0F = '\u{fe0f}';
const FE0E = '\u{fe0e}';
const ZWJ = '\u{200d}';
const KEYCAP = '\u{20e3}';
const BLACK_FLAG = '\u{1f3f4}';
const CANCEL_TAG = '\u{e007f}';

/** Bandeiras de subdivisão recomendadas (RGI): Inglaterra, Escócia, País de Gales. */
const VALID_TAG_FLAGS: ReadonlySet<string> = new Set(
  ['gbeng', 'gbsct', 'gbwls'].map(
    (code) =>
      BLACK_FLAG +
      [...code].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('') +
      CANCEL_TAG,
  ),
);

/** `true` se a sequência deve contar como emoji (exclui símbolos de texto como copyright e "TM"). */
function isCountable(seq: string): boolean {
  const first = seq.codePointAt(0) ?? 0;
  const codePoints = [...seq].length;
  if (codePoints > 1) {
    // Tecla, bandeira, tom de pele, ZWJ, tags ou seletor de variação: conta, exceto símbolo antigo + U+FE0E
    // (seletor de "apresentação de texto").
    return !(first < 0x2600 && codePoints === 2 && seq.endsWith(FE0E));
  }
  return first >= 0x2600 || EMOJI_PRESENTATION_RE.test(seq);
}

/** Chave canônica de um componente (sem ZWJ e sem tags). */
function canonicalComponent(component: string): string {
  const bare = component.replace(VARIATION_RE, '');
  if (bare.endsWith(KEYCAP)) return bare.slice(0, -KEYCAP.length) + FE0F + KEYCAP;
  if (MODIFIER_RE.test(bare)) return bare;
  return EMOJI_PRESENTATION_RE.test(bare) ? bare : bare + FE0F;
}

/** Chave canônica da sequência (ver topo do arquivo). */
export function canonicalEmoji(seq: string): string {
  if (VALID_TAG_FLAGS.has(seq)) return seq;
  const withoutTags = seq.replace(TAG_RE, '');
  const first = withoutTags.codePointAt(0) ?? 0;
  if (first >= 0x1f1e6 && first <= 0x1f1ff) return withoutTags; // bandeira de país
  return withoutTags.split(ZWJ).map(canonicalComponent).join(ZWJ);
}

/**
 * Maior número de componentes pictográficos de uma sequência ZWJ que vira **uma** chave (E7). As maiores
 * sequências RGI (família e casal se beijando) têm 4. Acima disso não é um emoji único plausível: cada
 * componente conta separado, e nenhuma chave tem mais de 3 ZWJ.
 */
export const MAX_ZWJ_COMPONENTS = 4;

/** Emojis do texto, na ordem em que aparecem (chaves canônicas, com repetição). */
export function extractEmojis(text: string): string[] {
  if (!PREFILTER_RE.test(text)) return [];
  const found: string[] = [];
  const push = (seq: string) => {
    if (isCountable(seq)) found.push(canonicalEmoji(seq));
  };
  for (const match of text.matchAll(EMOJI_RE)) {
    const seq = match[0];
    const components = seq.split(ZWJ);
    if (components.length > MAX_ZWJ_COMPONENTS) components.forEach(push);
    else push(seq);
  }
  return found;
}
