/**
 * Arquétipos (personalidades) e a regra que distribui um para cada pessoa.
 *
 * Cada arquétipo "pontuado" mede o quanto a pessoa foge da média da conversa numa característica
 * (ex.: proporção de áudios dela ÷ proporção de áudios da conversa). Só pontua quem passa de um
 * mínimo absoluto e de um mínimo relativo (`min`). A razão é calculada em cruz (inteiros, sem dividir duas
 * vezes) e o mínimo aceita só a tolerância relativa de 1e-9 (`meetsMin`): 0,6 ÷ 0,4 conta como 1,5, mas
 * 1,4999998 não (decisão T3). A ordenação usa a pontuação original, sem arredondar.
 *
 * A distribuição é gulosa e determinística:
 * 1. Em grupo (3+ pessoas com `messages` válido), quem mandou menos de 1/4 da média de mensagens vira
 *    **Modo Invisível**.
 * 2. Os pares (pessoa, arquétipo) com pontuação são ordenados por pontuação desc
 *    (empate → ordem canônica da pessoa em `rank.ts` → ordem do arquétipo nesta lista; "Coração Mole"
 *    vem primeiro, então ganha empates na dupla — decisão T4, sem mexer na pontuação).
 * 3. Cada pessoa recebe o primeiro par livre; cada arquétipo aceita no máximo
 *    `ceil(pessoas / arquétipos aplicáveis)` pessoas — assim, num grupo, eles não saem todos iguais.
 * 4. Quem sobrar vira **Equilíbrio em Pessoa**.
 *
 * Entrada fora do contrato (decisão T2): campo inválido (não finito, negativo ou, nas contagens de no
 * máximo uma por mensagem, maior que `messages`) só tira aquela pessoa daquele arquétipo; as taxas da
 * conversa (`ctx.sums`) já ignoram esses valores.
 *
 * Textos fixos e originais, sem gênero marcado; nenhum texto de mensagem entra aqui.
 */
import type { Archetype, PersonStats } from '../types.ts';
import {
  pairCount,
  perMessage,
  textMessages,
  validReplyMedian,
  validWords,
  type ChatContext,
  type ChatRate,
} from './context.ts';
import { valid } from './format.ts';

interface ScoredArchetype {
  archetype: Archetype;
  /** `true` = só grupo; `false` = só dupla; ausente = os dois. */
  group?: boolean;
  /** Pontuação (quanto maior, mais a cara da pessoa) ou `null` se não se aplica. */
  score: (p: PersonStats, ctx: ChatContext) => number | null;
  /** Pontuação mínima para valer (ver `meetsMin`). */
  min: number;
}

/** Tolerância relativa do mínimo: só absorve o ruído de ponto flutuante (decisão T3). */
const MIN_TOLERANCE = 1e-9;

/** `score ≥ min`, aceitando apenas o erro relativo de 1e-9 (1,4999998 continua abaixo de 1,5). */
export const meetsMin = (score: number, min: number): boolean => score >= min * (1 - MIN_TOLERANCE);

/**
 * (taxa da pessoa) ÷ (taxa da conversa). `null` se a pessoa não tem o mínimo absoluto ou se algum
 * valor é inválido/zero.
 */
function ratio(personCount: number, personBase: number, chat: ChatRate, minCount: number): number | null {
  const count = valid(personCount);
  const base = valid(personBase);
  if (!(count >= minCount) || !(base > 0) || !(chat.count > 0) || !(chat.base > 0)) return null;
  return (count * chat.base) / (base * chat.count);
}

export const ARCHETYPES = {
  motor: {
    id: 'motor',
    emoji: '🗣️',
    title: 'Motor da Resenha',
    description: 'Se a conversa está viva, é porque essa pessoa não deixou morrer. Nem por um dia.',
  },
  microfone: {
    id: 'microfone',
    emoji: '🎙️',
    title: 'Microfone Aberto',
    description: 'Digitar para quê? Uma linha de texto vira quatro minutos de áudio, com introdução.',
  },
  figurinhas: {
    id: 'figurinhas',
    emoji: '🃏',
    title: 'Curadoria de Figurinhas',
    description: 'Tem figurinha para tudo e GIF para o resto. Responde com arte, não com palavras.',
  },
  paparazzi: {
    id: 'paparazzi',
    emoji: '📸',
    title: 'Paparazzi do Rolê',
    description: 'Se não tem foto, não aconteceu. Todo o arquivo histórico passa por aqui.',
  },
  filosofia: {
    id: 'filosofia',
    emoji: '🧠',
    title: 'Mente Filosófica',
    description: 'Transforma "que horas a gente sai?" num debate sobre a natureza do tempo.',
  },
  coruja: {
    id: 'coruja',
    emoji: '🦉',
    title: 'Alma Noturna',
    description: 'Quando todo mundo dorme, essa pessoa vigia. As melhores ideias saem depois da meia-noite.',
  },
  despertador: {
    id: 'despertador',
    emoji: '🌅',
    title: 'Despertador Humano',
    description: 'Manda mensagem antes do sol nascer e ainda estranha quando ninguém responde.',
  },
  plateia: {
    id: 'plateia',
    emoji: '😂',
    title: 'Plateia Garantida',
    description: 'Ri de tudo e de todos. Qualquer piada, até a mais fraca, ganha um kkkk de cortesia.',
  },
  detetive: {
    id: 'detetive',
    emoji: '🔍',
    title: 'Detetive de Plantão',
    description: 'Quem? Quando? Onde? Por quê? Nenhum detalhe escapa do interrogatório.',
  },
  artista: {
    id: 'artista',
    emoji: '🎨',
    title: 'Artista do Emoji',
    description: 'Cada mensagem vem decorada. Às vezes a frase é só emoji, e todo mundo entende.',
  },
  ligeiro: {
    id: 'ligeiro',
    emoji: '⚡',
    title: 'Resposta na Ponta da Língua',
    description: 'A notificação nem terminou de tocar e a resposta já chegou.',
  },
  quebraGelo: {
    id: 'quebra-gelo',
    emoji: '🔔',
    title: 'Quebra-Gelo',
    description: 'O silêncio nunca dura muito: é quem chega com o assunto novo do dia.',
  },
  coracao: {
    id: 'coracao',
    emoji: '💘',
    title: 'Coração Mole',
    description: 'Carinho em forma de mensagem. Tem declaração guardada para o ano inteiro.',
  },
  invisivel: {
    id: 'invisivel',
    emoji: '🫥',
    title: 'Modo Invisível',
    description: 'Lê tudo, aparece de vez em quando e some de novo. Quando fala, todo mundo presta atenção.',
  },
  equilibrio: {
    id: 'equilibrio',
    emoji: '⚖️',
    title: 'Equilíbrio em Pessoa',
    description: 'Nem demais, nem de menos: participa na medida certa e segura as pontas da conversa.',
  },
} satisfies Record<string, Archetype>;

const SCORED: readonly ScoredArchetype[] = [
  {
    archetype: ARCHETYPES.coracao,
    group: false,
    // Mesmo critério dos outros (≥ 1,5× a taxa da conversa). Fica no topo da lista para ganhar empates.
    score: (p, ctx) =>
      ratio(perMessage(p, pairCount(ctx.stats, 'loveWords', p.name)), p.messages, ctx.sums.loveWords, 3),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.motor,
    score: (p, ctx) => {
      const messages = valid(p.messages);
      const { messages: total, messagesPeople } = ctx.sums;
      return Number.isFinite(messages) && total > 0 ? (messages * messagesPeople) / total : null;
    },
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.microfone,
    score: (p, ctx) => ratio(perMessage(p, p.media.audio), p.messages, ctx.sums.audio, 5),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.figurinhas,
    score: (p, ctx) =>
      ratio(
        perMessage(p, valid(p.media.sticker) + valid(p.media.gif)),
        p.messages,
        ctx.sums.stickerAndGif,
        5,
      ),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.paparazzi,
    score: (p, ctx) =>
      ratio(
        perMessage(p, valid(p.media.image) + valid(p.media.video)),
        p.messages,
        ctx.sums.photoAndVideo,
        5,
      ),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.filosofia,
    // Palavras por mensagem de texto da pessoa ÷ a da conversa; exige 10 mensagens **de texto**.
    score: (p, ctx) => {
      const texts = textMessages(p);
      return texts >= 10 ? ratio(validWords(p), texts, ctx.sums.words, 1) : null;
    },
    min: 1.4,
  },
  {
    archetype: ARCHETYPES.coruja,
    score: (p, ctx) => ratio(perMessage(p, p.nightMessages), p.messages, ctx.sums.night, 5),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.despertador,
    score: (p, ctx) => ratio(perMessage(p, p.earlyMessages), p.messages, ctx.sums.early, 5),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.plateia,
    score: (p, ctx) => ratio(perMessage(p, p.laughs), p.messages, ctx.sums.laughs, 5),
    min: 1.4,
  },
  {
    archetype: ARCHETYPES.detetive,
    score: (p, ctx) => ratio(perMessage(p, p.questions), p.messages, ctx.sums.questions, 5),
    min: 1.4,
  },
  {
    archetype: ARCHETYPES.artista,
    score: (p, ctx) => ratio(p.emojis, p.messages, ctx.sums.emojis, 10),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.ligeiro,
    // A mediana da conversa vem pronta do contexto (calculada uma vez por relatório).
    score: (p, ctx) => {
      const mine = validReplyMedian(p);
      if (!Number.isFinite(mine) || !(valid(p.messages) >= 5) || ctx.replyMedian === null) return null;
      // Piso de 0,5 min para quem responde "na hora" não ter pontuação infinita.
      return ctx.replyMedian / Math.max(mine, 0.5);
    },
    min: 2,
  },
  {
    archetype: ARCHETYPES.quebraGelo,
    score: (p, ctx) => ratio(perMessage(p, p.conversationStarts), p.messages, ctx.sums.starts, 3),
    min: 1.5,
  },
];

/** Arquétipo de cada pessoa, por nome. Função pura e determinística. */
export function assignArchetypes(ctx: ChatContext): Map<string, Archetype> {
  const result = new Map<string, Archetype>();
  const { messages: total, messagesPeople } = ctx.sums;
  if (ctx.isGroup && messagesPeople >= 3) {
    // messages < média / 4, em inteiros: messages × 4 × pessoas < total.
    for (const p of ctx.people) {
      const messages = valid(p.messages);
      if (messages * 4 * messagesPeople < total) result.set(p.name, ARCHETYPES.invisivel);
    }
  }

  const applicable = SCORED.filter((a) => a.group === undefined || a.group === ctx.isGroup);
  const cap = Math.ceil(ctx.n / applicable.length);
  const candidates: { person: number; archetype: number; score: number }[] = [];
  ctx.people.forEach((p, person) => {
    if (result.has(p.name)) return;
    applicable.forEach((a, archetype) => {
      const score = a.score(p, ctx);
      if (score !== null && Number.isFinite(score) && meetsMin(score, a.min)) {
        candidates.push({ person, archetype, score });
      }
    });
  });
  candidates.sort((x, y) => y.score - x.score || x.person - y.person || x.archetype - y.archetype);

  const used = new Map<number, number>();
  for (const c of candidates) {
    const person = ctx.people[c.person]!;
    const def = applicable[c.archetype]!;
    if (result.has(person.name) || (used.get(c.archetype) ?? 0) >= cap) continue;
    result.set(person.name, def.archetype);
    used.set(c.archetype, (used.get(c.archetype) ?? 0) + 1);
  }
  for (const p of ctx.people) if (!result.has(p.name)) result.set(p.name, ARCHETYPES.equilibrio);
  return result;
}
