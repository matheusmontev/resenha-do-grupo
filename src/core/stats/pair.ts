/**
 * Detectores das métricas de conversa a dois (`PairStats`). Cada um diz se a mensagem de texto tem a
 * expressão; a mensagem conta uma vez. O texto é testado em minúsculas, sem acentos.
 *
 * Sem lookbehind (`(?<!…)`): Safari < 16.4 não aceita e a expressão quebraria o carregamento do módulo.
 * A borda de palavra é "início do texto ou um caractere que não é letra".
 */

/** Início de palavra: começo do texto ou um caractere que não é letra. */
const B = '(?:^|[^\\p{L}])';
/** Fim de palavra: fim do texto ou um caractere que não é letra. */
const E = '(?![\\p{L}])';

/** "bom dia", "bom diaaa", "bomdia", "bm dia", "bom diiia", "bons dias", "bon dia". */
const GOOD_MORNING_RE = new RegExp(`${B}bo*[mn]+s?\\s*di+a+s?${E}`, 'u');

/** "boa noite", "boaa noitee", "boanoite", "boa noitinha", "boas noites". */
const GOOD_NIGHT_RE = new RegExp(`${B}bo*a+s?\\s*noi+t(?:e+|inha)s?${E}`, 'u');

/**
 * Palavras carinhosas (lista própria): "te amo", "te adoro", "amo voce/vc", "saudade(s)", "amor",
 * "amorzinho/a", "amore", "mozao/mozinho", "meu bem", "benzinho", "lindo/a(s)", "lindao/lindona", "lindeza", "fofo/a",
 * "fofinho/a", "paixao", "coracao", "gostoso/a", "chuchu/xuxu", "princesa", "principe", "minha vida",
 * "meu anjo", "beijo(s)/beijinho(s)", "bjs".
 */
const LOVE_WORDS_RE = new RegExp(
  `${B}(?:te amo+|te adoro|amo (?:voce|vc|tu)|saudade+s?|amo+r(?:zinh[oa]|e|eco)?|mozao|mozinho|meu bem|benzinho|lind(?:[oa]s?|eza|ao|ona)|fof(?:[oa]s?|inh[oa]s?)|paixao|coracao|gostos[oa]|chuchu|xuxu|princesa|principe|minha vida|meu anjo|beij(?:o|os|inho|inhos)|bjs?)${E}`,
  'u',
);

/** Emojis carinhosos que também contam como `loveWords`. */
const LOVE_EMOJI_RE = /[❤😍🥰😘💕💖💗💘💞💓😻💋]/u;

const ACCENTS_RE = /\p{M}/gu;

/** Minúsculas sem acentos (NFD sem marcas combinantes). */
export function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(ACCENTS_RE, '');
}

/** Detecções de uma mensagem de texto (já passada por `fold`). */
export interface PairFlags {
  goodMorning: boolean;
  goodNight: boolean;
  love: boolean;
}

/** Testa "bom dia", "boa noite" e palavras carinhosas num texto já passado por `fold`. */
export function pairFlags(folded: string): PairFlags {
  return {
    goodMorning: GOOD_MORNING_RE.test(folded),
    goodNight: GOOD_NIGHT_RE.test(folded),
    love: LOVE_WORDS_RE.test(folded) || LOVE_EMOJI_RE.test(folded),
  };
}
