import { STOPWORDS } from './stopwords.ts';

/**
 * Análise do texto de uma mensagem: palavras, chaves do ranking, risadas, perguntas e caracteres.
 *
 * Definições (documentadas também no PR da Tarefa 3):
 * - **Palavra** (`words`): cada ocorrência de um dos itens abaixo, nesta ordem de prioridade:
 *   1. link (`http://…`, `https://…` ou `www.…`, até o próximo espaço; pontuação no fim — `.`, `,`, `)`,
 *      `?`, `!`… — fica fora do link: em "viu (https://exemplo.com)?" o `?` é da frase);
 *   2. e-mail (`nome@dominio.com`), um token só;
 *   3. menção (`@⁨Nome Composto⁩`, com os isoladores U+2068/U+2069 da exportação, ou `@nome`/`@5511…`);
 *   4. sequência de letras/dígitos Unicode (com acentos e marcas combinantes), que pode ter apóstrofo
 *      ou hífen no meio (`d'água`, `guarda-chuva`).
 *   Emojis (inclusive o dígito de uma tecla como `1️⃣`, que é emoji, não palavra), seletores de variação e
 *   pontuação não são palavras. Números ("10") são palavras; `R$ 50,00` são 3 (`R`, `50`, `00`).
 * - **Chave do ranking** (`topWords`): só itens do tipo 4, em minúsculas (NFC) **sem tirar acento**
 *   ("café" ≠ "cafe"), com pelo menos 3 letras, que não sejam número puro, risada ou stopword (inclui
 *   `http`, `https` e `www` soltos). Links, e-mails e menções nunca entram no ranking.
 * - **Risada:** ver `isLaughToken`. A mensagem conta uma vez, não importa quantas risadas tenha.
 * - **Pergunta:** a mensagem tem `?` fora de links (o `?` de query string não conta).
 * - **Caracteres** (`chars`): code points Unicode do texto (um emoji com tom de pele ou ZWJ conta mais de um).
 *   Code points são baratos, determinísticos e não dependem da versão do ICU do navegador.
 */

/** Pontuação que não termina um link (fica para a frase). */
const URL_TAIL = `[^\\s.,;:!?)\\]}>"'\\u{201d}\\u{2019}\\u{2026}]`;
/** Início de link. */
const URL_START = '(?:https?:\\/\\/|www\\.)';
/**
 * Link. O fim do link é o último caractere que não é pontuação; a exceção é um `?` logo depois de `=` ou
 * `&` **dentro da query** (o link já tem um `?` antes, como em `?q=?`), que é parte do link. Só o `?` depois
 * do link completo é pergunta (`Viu https://x.org/arquivo=?` é pergunta).
 * Linear: o `\S*` consome a parte que percorre; o lookbehind só pode falhar no 1º `?` do link (os seguintes
 * já têm um `?` antes deles), então cada link custa O(tamanho).
 */
const URL = `${URL_START}(?:\\S*(?:(?<=${URL_START}\\S*\\?\\S*[=&])\\?|${URL_TAIL}))?`;
/**
 * E-mail: parte local de 1 a 64 caracteres de e-mail (letras, marcas, dígitos e `. _ % + -`; nada de `/`,
 * `(`, `:` etc., para não engolir um link ou uma menção que vem antes, como em `(https://x.org/@ana/y)`),
 * `@` e o domínio completo, com quantos rótulos tiver (rótulos aceitam marcas combinantes: `café` em NFD).
 * A parte local só é tentada quando há `@` a até 64 caracteres (limite constante por posição), e o domínio
 * usa classes disjuntas que consomem o que percorrem: o custo fica linear mesmo em textos como "a.a.a.a…"
 * sem `@` (sem ReDoS).
 */
const EMAIL_LOCAL = '[\\p{L}\\p{M}\\p{N}._%+-]{1,64}';
const EMAIL_LABEL = '[\\p{L}\\p{M}\\p{N}-]+';
const EMAIL = `(?=${EMAIL_LOCAL}@)${EMAIL_LOCAL}@${EMAIL_LABEL}(?:\\.${EMAIL_LABEL})*`;
/**
 * Menção. Entre isoladores U+2068/U+2069, vai até o isolador de fechamento ou o fim da linha (o nome
 * inteiro é 1 token, qualquer que seja o tamanho). A varredura consome o que percorre, então é linear.
 */
const MENTION = '@\\u{2068}[^\\u{2069}\\n]*\\u{2069}?|@[\\p{L}\\p{N}_.+-]+';
/** Tecla (dígito + `U+20E3`): é emoji, não palavra. */
const KEYCAP = '[#*0-9]\\u{fe0f}?\\u{20e3}';
/** Dígito que não é o início de uma tecla. */
const DIGIT = '\\p{N}(?!\\u{fe0f}?\\u{20e3})';
/** Marca combinante que não é seletor de variação nem "keycap" (esses pertencem a emojis). */
const MARK = '(?![\\u{fe00}-\\u{fe0f}\\u{20e3}])\\p{M}';
const SEGMENT = `(?:\\p{L}|${DIGIT})(?:\\p{L}|${DIGIT}|${MARK})*`;
const WORD = `${SEGMENT}(?:['\\u{2019}-]${SEGMENT})*`;

/** Grupos: 1 = link, 2 = e-mail, 3 = menção, 4 = tecla (não conta), 5 = palavra. */
const TOKEN_RE = new RegExp(`(${URL})|(${EMAIL})|(${MENTION})|(${KEYCAP})|(${WORD})`, 'giu');
const URL_RE = new RegExp(URL, 'giu');
const URL_PREFILTER_RE = /https?:\/\/|www\./i;

const ONLY_DIGITS_RE = /^\p{N}+$/u;
const LETTER_RE = /\p{L}/gu;
const NON_ASCII_RE = /[^\u{20}-\u{7e}\t\n\r]/u;
const MARKS_RE = /\p{M}/gu;
const SEGMENT_SPLIT_RE = /['\u{2019}-]/u;
const SPACE_RE = /\s/;

/**
 * Risadas, testadas em cada palavra em minúsculas e sem acento (palavra inteira; com hífen ou apóstrofo,
 * todas as partes precisam ser risada, como em "haha-haha"):
 * - `kkk`, `kkkkj`, `ksks`, `sksksk`… — só `k`, `s` e `j`, com ≥ 3 letras e ≥ 2 `k` (`kk` não conta);
 * - `rs`, `rsrs`, `rsrsrs`…;
 * - `haha`, `hahaha`, `hahahá`, `hehe`, `hihi`, `huahua`, `ahahah`… — `h+vogal+` repetido ≥ 2 vezes;
 * - `aushaush`, `huashuash`… — só `a`, `h`, `s`, `u`, com ≥ 5 letras e ≥ 2 `h`.
 *
 * Exceção: "RS" em maiúsculas logo depois de vírgula ("Porto Alegre, RS") é a sigla do estado.
 */
const LAUGH_RE =
  /^(?:(?=[kjs]{3,}$)[js]*k[js]*k[kjs]*|(?:rs)+|[aeiu]?(?:h+[aeiu]+){2,}h*|(?=[^h]*h[^h]*h)[ahsu]{5,})$/;

/** Minúsculas sem acento (só normaliza quando há caractere fora do ASCII, por desempenho). */
function stripAccents(lower: string): string {
  return NON_ASCII_RE.test(lower) ? lower.normalize('NFD').replace(MARKS_RE, '') : lower;
}

/** `true` se a palavra (já em minúsculas) é uma risada. */
export function isLaughToken(lower: string): boolean {
  const plain = stripAccents(lower);
  if (LAUGH_RE.test(plain)) return true;
  if (!SEGMENT_SPLIT_RE.test(plain)) return false;
  return plain.split(SEGMENT_SPLIT_RE).every((part) => LAUGH_RE.test(part));
}

/**
 * `true` se o caractere antes de `index`, pulando todos os espaços, é uma vírgula: ", RS" ou ",    RS"
 * é sigla de estado, não risada.
 */
function afterComma(text: string, index: number): boolean {
  let i = index - 1;
  while (i >= 0 && SPACE_RE.test(text.charAt(i))) i--;
  return text.charAt(i) === ',';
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
    const token = match[5];
    if (match[4] !== undefined) continue; // tecla: é emoji
    words++;
    if (token === undefined) continue; // link, e-mail ou menção
    const key = toKey(token);
    if (isLaughToken(key)) {
      if (token !== 'RS' || !afterComma(text, match.index)) {
        laugh = true;
      }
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

/** Texto sem os links (para os detectores da dupla não acharem palavras dentro de URLs). */
export function withoutLinks(text: string): string {
  return URL_PREFILTER_RE.test(text) ? text.replace(URL_RE, ' ') : text;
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
