import { withoutLinks } from './text.ts';

/**
 * Detectores das métricas de conversa a dois (`PairStats`). Cada um diz se a mensagem de texto tem a
 * expressão; a mensagem conta uma vez. O texto é testado sem links (uma URL com "amor" não conta), em
 * minúsculas e sem acentos; palavras de uma expressão podem estar separadas por espaços, quebras de linha
 * ou hífen ("bom-dia", "te\namo").
 *
 * Sem lookbehind (`(?<!…)`): Safari < 16.4 não aceita e a expressão quebraria o carregamento do módulo.
 * A borda de palavra é "início do texto ou um caractere que não é letra".
 */

/** Início de palavra: começo do texto ou um caractere que não é letra. */
const B = '(?:^|[^\\p{L}])';
/** Fim de palavra: fim do texto ou um caractere que não é letra. */
const E = '(?![\\p{L}])';
/** Separador entre as palavras de uma expressão (pode ser nenhum: "bomdia", "teamo"). */
const S = '[\\s-]*';
/** Separador obrigatório (pelo menos um espaço, quebra de linha ou hífen). */
const S1 = '[\\s-]+';

/** "bom dia", "bom-dia", "bom diaaa", "bomdia", "bm dia", "bom diiia", "bons dias", "bon dia". */
const GOOD_MORNING_RE = new RegExp(`${B}bo*[mn]+s?${S}di+a+s?${E}`, 'u');

/** "boa noite", "boa-noite", "boaa noitee", "boanoite", "boa noitinha", "boas noites". */
const GOOD_NIGHT_RE = new RegExp(`${B}bo*a+s?${S}noi+t(?:e+|inha)s?${E}`, 'u');

/**
 * Palavras carinhosas (lista própria): "te amo"/"teamo", "te adoro", "amo você(s)/vc(s)/tu", "saudade(s)",
 * "amor", "amorzinho/a", "amorzão", "amore", "mozão", "mozinho", "meu bem", "benzinho", "lindo/a(s)",
 * "lindão/lindona", "lindeza", "fofo/a(s)", "fofinho/a(s)", "paixão", "coração", "chuchu/xuxu",
 * "princesa", "príncipe", "minha vida", "meu anjo", "beijo(s)", "beijão", "beijinho(s)", "bj", "bjs",
 * "bjo(s)", "bjss", "bjinho(s)".
 *
 * Expressões de exasperação com "amor" ("pelo amor de Deus", "pelamor", "por amor") não contam.
 */
const LOVE_WORDS_RE = new RegExp(
  `${B}(?:te${S}amo+|te${S1}adoro|amo${S1}(?:voces?|vcs?|tu)|saudade+s?|amo+r(?:zinh[oa]|za+o|e|eco)?|mozao|mozinho|meu${S1}bem|benzinho|lind(?:[oa]s?|eza|ao|ona)|fof(?:[oa]s?|inh[oa]s?)|paixao|coracao|chuchu|xuxu|princesa|principe|minha${S1}vida|meu${S1}anjo|beij(?:o|os|ao|inho|inhos)|bj(?:[ou]s*|s+|inhos?)?)${E}`,
  'u',
);

/** Exasperação, não carinho: removida antes de procurar as palavras carinhosas. */
const NOT_LOVE_RE = new RegExp(
  `${B}(?:pel[oa]${S1}amor|por${S1}amor|pelamor)(?:${S1}de${S1}deus)?${E}`,
  'gu',
);

/** Emojis carinhosos (corações de todas as cores, apaixonado, beijo…) que também contam como `loveWords`. */
const LOVE_EMOJI_RE = /[❤♥❣😍🥰😘😚😻💋💌💕💖💗💘💝💞💓💟💜🖤🧡💙💚💛🤍🤎🩷🩵🩶🫶]/u;

const ACCENTS_RE = /\p{M}/gu;

/** Minúsculas sem acentos (NFD sem marcas combinantes; tira também `U+FE0F`). */
export function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(ACCENTS_RE, '');
}

/** Detecções de uma mensagem de texto. */
export interface PairFlags {
  goodMorning: boolean;
  goodNight: boolean;
  love: boolean;
}

/** Testa "bom dia", "boa noite" e palavras carinhosas no texto de uma mensagem. */
export function pairFlags(text: string): PairFlags {
  const folded = fold(withoutLinks(text));
  return {
    goodMorning: GOOD_MORNING_RE.test(folded),
    goodNight: GOOD_NIGHT_RE.test(folded),
    love: LOVE_EMOJI_RE.test(folded) || LOVE_WORDS_RE.test(folded.replace(NOT_LOVE_RE, ' ')),
  };
}
