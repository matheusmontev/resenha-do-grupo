/**
 * Arquétipos (personalidades) e a regra que distribui um para cada pessoa.
 *
 * Cada arquétipo "pontuado" mede o quanto a pessoa foge da média da conversa numa característica
 * (ex.: proporção de áudios dela ÷ proporção de áudios da conversa). Só pontua quem passa de um
 * mínimo absoluto e de um mínimo relativo (`min`). A distribuição é gulosa e determinística:
 *
 * 1. Em grupo (3+ pessoas), quem mandou menos de 1/4 da média de mensagens vira **Modo Invisível**.
 * 2. Os pares (pessoa, arquétipo) com pontuação são ordenados por pontuação desc
 *    (empate → ordem canônica da pessoa em `rank.ts` → ordem do arquétipo nesta lista).
 * 3. Cada pessoa recebe o primeiro par livre; cada arquétipo aceita no máximo
 *    `ceil(pessoas / arquétipos aplicáveis)` pessoas — assim, num grupo, eles não saem todos iguais.
 * 4. Quem sobrar vira **Equilíbrio em Pessoa**.
 *
 * Textos fixos e originais; nenhum texto de mensagem entra aqui.
 */
import type { Archetype, PersonStats } from '../types.ts';
import { pairCount, textMessages, type ChatContext } from './context.ts';

interface ScoredArchetype {
  archetype: Archetype;
  /** `true` = só grupo; `false` = só dupla; ausente = os dois. */
  group?: boolean;
  /** Pontuação (quanto maior, mais a cara da pessoa) ou `null` se não se aplica. */
  score: (p: PersonStats, ctx: ChatContext) => number | null;
  /** Pontuação mínima para valer. */
  min: number;
}

/** (taxa da pessoa) ÷ (taxa da conversa); `null` se a pessoa não tem o mínimo absoluto. */
function ratio(
  personCount: number,
  personBase: number,
  chatCount: number,
  chatBase: number,
  minCount: number,
) {
  if (personCount < minCount || personBase <= 0 || chatCount <= 0 || chatBase <= 0) return null;
  return personCount / personBase / (chatCount / chatBase);
}

/** Mediana de uma lista não vazia. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const finiteMedians = (ctx: ChatContext): number[] =>
  ctx.people.flatMap((p) =>
    p.medianReplyMinutes !== null && Number.isFinite(p.medianReplyMinutes) ? [p.medianReplyMinutes] : [],
  );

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
    description: 'Se não tem foto, não aconteceu. O arquivo histórico da turma passa por aqui.',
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
    title: 'Coruja da Madrugada',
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
    archetype: ARCHETYPES.motor,
    score: (p, ctx) => (ctx.sums.messages > 0 ? (p.messages / ctx.sums.messages) * ctx.n : null),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.microfone,
    score: (p, ctx) => ratio(p.media.audio, p.messages, ctx.sums.audio, ctx.sums.messages, 5),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.figurinhas,
    score: (p, ctx) =>
      ratio(p.media.sticker + p.media.gif, p.messages, ctx.sums.stickerAndGif, ctx.sums.messages, 5),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.paparazzi,
    score: (p, ctx) =>
      ratio(p.media.image + p.media.video, p.messages, ctx.sums.photoAndVideo, ctx.sums.messages, 5),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.filosofia,
    // Palavras por mensagem de texto da pessoa ÷ a da conversa.
    score: (p, ctx) =>
      p.messages >= 10 ? ratio(p.words, textMessages(p), ctx.sums.words, ctx.sums.textMessages, 1) : null,
    min: 1.4,
  },
  {
    archetype: ARCHETYPES.coruja,
    score: (p, ctx) => ratio(p.nightMessages, p.messages, ctx.sums.night, ctx.sums.messages, 5),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.despertador,
    score: (p, ctx) => ratio(p.earlyMessages, p.messages, ctx.sums.early, ctx.sums.messages, 5),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.plateia,
    score: (p, ctx) => ratio(p.laughs, p.messages, ctx.sums.laughs, ctx.sums.messages, 5),
    min: 1.4,
  },
  {
    archetype: ARCHETYPES.detetive,
    score: (p, ctx) => ratio(p.questions, p.messages, ctx.sums.questions, ctx.sums.messages, 5),
    min: 1.4,
  },
  {
    archetype: ARCHETYPES.artista,
    score: (p, ctx) => ratio(p.emojis, p.messages, ctx.sums.emojis, ctx.sums.messages, 10),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.ligeiro,
    score: (p, ctx) => {
      const mine = p.medianReplyMinutes;
      if (mine === null || !Number.isFinite(mine) || p.messages < 5) return null;
      const all = finiteMedians(ctx);
      if (all.length < 2) return null;
      // Piso de 0,5 min para quem responde "na hora" não ter pontuação infinita.
      return median(all) / Math.max(mine, 0.5);
    },
    min: 2,
  },
  {
    archetype: ARCHETYPES.quebraGelo,
    score: (p, ctx) => ratio(p.conversationStarts, p.messages, ctx.sums.starts, ctx.sums.messages, 3),
    min: 1.5,
  },
  {
    archetype: ARCHETYPES.coracao,
    group: false,
    // Arquétipo próprio da dupla: pesa 1,5× para ganhar de um empate com os genéricos.
    score: (p, ctx) => {
      const r = ratio(
        pairCount(ctx.stats, 'loveWords', p.name),
        p.messages,
        ctx.sums.loveWords,
        ctx.sums.messages,
        3,
      );
      return r === null ? null : r * 1.5;
    },
    min: 1.5,
  },
];

/** Arquétipo de cada pessoa, por nome. Função pura e determinística. */
export function assignArchetypes(ctx: ChatContext): Map<string, Archetype> {
  const result = new Map<string, Archetype>();
  const average = ctx.sums.messages / ctx.n;
  if (ctx.isGroup && ctx.n >= 3) {
    for (const p of ctx.people) if (p.messages * 4 < average) result.set(p.name, ARCHETYPES.invisivel);
  }

  const applicable = SCORED.filter((a) => a.group === undefined || a.group === ctx.isGroup);
  const cap = Math.ceil(ctx.n / applicable.length);
  const candidates: { person: number; archetype: number; score: number }[] = [];
  ctx.people.forEach((p, person) => {
    if (result.has(p.name)) return;
    applicable.forEach((a, archetype) => {
      const score = a.score(p, ctx);
      if (score !== null && Number.isFinite(score) && score >= a.min) {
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
