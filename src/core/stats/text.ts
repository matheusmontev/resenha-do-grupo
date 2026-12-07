import { STOPWORDS } from './stopwords.ts';

/**
 * Análise do texto de uma mensagem: palavras, chaves do ranking, risadas, perguntas e caracteres.
 *
 * Definições (documentadas também no PR da Tarefa 3):
 * - **Palavra** (`words`): cada ocorrência de um dos itens abaixo, nesta ordem de prioridade:
 *   1. link (`http://…`, `https://…` ou `www.…`, até o próximo espaço);
 *   2. menção (`@⁨Nome Composto⁩`, com os isoladores U+2068/U+2069 da exportação, ou `@nome`/`@5511…`);
 *   3. sequência de letras/dígitos Unicode (com acentos e marcas combinantes), que pode ter apóstrofo
 *      ou hífen no meio (`d'água`, `guarda-chuva`).
 *   Emojis (inclusive o dígito de uma tecla como `1️⃣`) e pontuação não são palavras. Números ("10") são palavras.
 * - **Chave do ranking** (`topWords`): só itens do tipo 3, em minúsculas (NFC), com pelo menos 3 letras,
 *   que não sejam número puro, risada ou stopword. Links e menções nunca entram no ranking.
 * - **Risada:** ver `isLaughToken`. A mensagem conta uma vez, não importa quantas risadas tenha.
 * - **Pergunta:** a mensagem tem `?` fora de links (o `?` de query string não conta).
 * - **Caracteres** (`chars`): code points Unicode do texto (um emoji com tom de pele ou ZWJ conta mais de um).
 *   Code points são baratos, determinísticos e não dependem da versão do ICU do navegador.
 */

/** Item 1, 2 ou 3 da definição de palavra. Os grupos dizem o tipo: 1 = link, 2 = menção, 3 = palavra. */
const TOKEN_RE =
  /((?:https?:\/\/|www\.)\S+)|(@\u{2068}[^\u{2069}\n]*\u{2069}?|@[\p{L}\p{N}_.+-]+)|([\p{L}\p{N}](?:[\p{L}\p{N}]|(?![\u{fe00}-\u{fe0f}\u{20e3}])\p{M})*(?:['\u{2019}-][\p{L}\p{N}](?:[\p{L}\p{N}]|(?![\u{fe00}-\u{fe0f}\u{20e3}])\p{M})*)*(?![\u{fe0f}\u{20e3}]))/giu;

const URL_RE = /(?:https?:\/\/|www\.)\S+/giu;
const ONLY_DIGITS_RE = /^\p{N}+$/u;
const LETTER_RE = /\p{L}/gu;
const NON_ASCII_RE = /[^\u{20}-\u{7e}\t\n\r]/u;

/**
 * Risadas, testadas em cada palavra em minúsculas (palavra inteira):
 * - `kkk`, `kkkkj`, `ksks`, `sksksk`… — só `k`, `s` e `j`, com ≥ 3 letras e ≥ 2 `k`;
 * - `rs`, `rsrs`, `rsrsrs`…;
 * - `haha`, `hahaha`, `hehe`, `hihi`, `huahua`, `ahahah`… — `h+vogal+` repetido ≥ 2 vezes;
 * - `aushaush`, `huashuash`… — só `a`, `h`, `s`, `u`, com ≥ 5 letras e ≥ 2 `h`.
 */
const LAUGH_RE =
  /^(?:(?=[kjs]{3,}$)[js]*k[js]*k[kjs]*|(?:rs)+|[aeiu]?(?:h+[aeiu]+){2,}h*|(?=[^h]*h[^h]*h)[ahsu]{5,})$/;

/** `true` se a palavra (já em minúsculas) é uma risada. */
export function isLaughToken(lower: string): boolean {
  return LAUGH_RE.test(lower);
}

/** Resultado da análise do texto de uma mensagem. */
export interface TextAnalysis {
  /** Número de palavras (definição no topo do arquivo). */
  words: number;
  /** Chaves do ranking de palavras, na ordem em que aparecem (com repetição). */
  keys: string[];
  /** A mensagem tem risada. */
  laugh: boolean;
}

/** Quantidade de letras Unicode da palavra. */
function letterCount(token: string): number {
  return token.match(LETTER_RE)?.length ?? 0;
}

/** Minúsculas + NFC (só normaliza quando há caractere fora do ASCII, por desempenho). */
export function toKey(token: string): string {
  const lower = token.toLowerCase();
  return NON_ASCII_RE.test(lower) ? lower.normalize('NFC') : lower;
}

/** Conta palavras, extrai as chaves do ranking e detecta risada. */
export function analyzeText(text: string): TextAnalysis {
  let words = 0;
  let laugh = false;
  const keys: string[] = [];
  // Laço com `exec` em vez de `matchAll` (que clona a expressão a cada chamada): é o trecho mais quente.
  TOKEN_RE.lastIndex = 0;
  for (let match = TOKEN_RE.exec(text); match; match = TOKEN_RE.exec(text)) {
    words++;
    const token = match[3];
    if (token === undefined) continue; // link ou menção
    const key = toKey(token);
    if (isLaughToken(key)) {
      laugh = true;
      continue;
    }
    // Filtros do mais barato ao mais caro (menos de 3 code units ⇒ menos de 3 letras).
    if (key.length < 3 || STOPWORDS.has(key) || ONLY_DIGITS_RE.test(key) || letterCount(key) < 3) continue;
    keys.push(key);
  }
  return { words, keys, laugh };
}

/** `true` se o texto tem `?` fora de links. */
export function isQuestion(text: string): boolean {
  if (!text.includes('?')) return false;
  return text.replace(URL_RE, ' ').includes('?');
}

/** Número de code points Unicode do texto. */
export function countChars(text: string): number {
  let surrogatePairs = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        surrogatePairs++;
        i++;
      }
    }
  }
  return text.length - surrogatePairs;
}
