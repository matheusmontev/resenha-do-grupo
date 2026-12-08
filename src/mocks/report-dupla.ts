/**
 * Relatório de EXEMPLO de uma conversa a dois fictícia (~1 ano), com `stats.pair`.
 * Nomes, números e frases inventados. Usado pela UI antes de o motor real existir.
 */
import type { Report } from '../core/types.ts';
import { buildReport, type ChatSpec, type PersonSpec } from './build.ts';
import {
  ARCHETYPES,
  TROPHY_APAGADOR,
  TROPHY_CORUJA,
  TROPHY_FIGURINHA,
  TROPHY_LOCUTOR,
  TROPHY_MADRUGADOR,
  TROPHY_PUXA_ASSUNTO,
  TROPHY_RELAMPAGO,
  TROPHY_TAGARELA,
} from './catalog.ts';

const LARISSA = 'Larissa Prado';
const GUSTAVO = 'Gustavo Nery';

const people: PersonSpec[] = [
  {
    name: LARISSA,
    messages: 11240,
    media: { image: 420, video: 90, audio: 610, sticker: 980, gif: 70, document: 6, other: 14 },
    deleted: 33,
    edited: 51,
    questions: 1650,
    laughs: 3100,
    emojis: 5200,
    wordsPerText: 5.2,
    conversationStarts: 190,
    medianReplyMinutes: 1.8,
    hourProfile: 'evening',
    weekendBias: 1.1,
    activeDays: 347,
    longestStreakDays: 160,
    longestMessageWords: 230,
    longestMonologue: 19,
    firstOffsetDays: 0,
    lastOffsetDays: 0,
    topWords: ['amor', 'saudade', 'jantar', 'filme', 'gatinho'],
    topEmojis: ['❤️', '🥰', '😂', '🙈', '😘'],
    archetype: ARCHETYPES.romantica,
  },
  {
    name: GUSTAVO,
    messages: 9875,
    media: { image: 310, video: 60, audio: 1210, sticker: 140, gif: 12, document: 20, other: 25 },
    deleted: 12,
    edited: 20,
    questions: 900,
    laughs: 2300,
    emojis: 2100,
    wordsPerText: 4.4,
    conversationStarts: 158,
    medianReplyMinutes: 3.4,
    hourProfile: 'morning',
    weekendBias: 1.2,
    activeDays: 340,
    longestStreakDays: 160,
    longestMessageWords: 140,
    longestMonologue: 22,
    firstOffsetDays: 0,
    lastOffsetDays: 0,
    topWords: ['linda', 'trabalho', 'chegando', 'pizza', 'amor'],
    topEmojis: ['😂', '❤️', '😴', '🍕', '👀'],
    archetype: ARCHETYPES.pragmatico,
  },
];

const chat: ChatSpec = {
  title: 'Larissa ❤️',
  isGroup: false,
  seed: 4242,
  start: Date.UTC(2025, 11, 20, 10, 3, 0),
  end: Date.UTC(2026, 11, 5, 22, 17, 0),
  // dez/25 … dez/26 (junho de Dia dos Namorados)
  monthWeights: [0.4, 1, 0.95, 1, 1.05, 1.1, 1.3, 1, 0.9, 0.95, 1, 1.05, 0.2],
  activeDays: 349,
  busiestDay: { date: '2026-06-12', count: 640 },
  longestStreak: { start: '2026-03-02', days: 171 },
  // 2 dias do período sem mensagem (349 ativos em 351) ⇒ silêncio ≥ 24 h.
  longestSilence: { start: Date.UTC(2026, 8, 13, 2, 40, 0), hours: 31.25 },
  events: { joined: 0, left: 0, added: 0, removed: 0, renamed: 0 },
  people,
  backgroundWords: [
    'hoje',
    'casa',
    'chegou',
    'mercado',
    'série',
    'episódio',
    'domingo',
    'mãe',
    'cachorro',
    'almoço',
    'uber',
    'chuva',
    'frio',
    'sorvete',
    'viagem',
  ],
  backgroundWordShare: 0.02,
  backgroundEmojis: ['😍', '🥺', '💕', '😘', '🤣', '🙄', '😴', '☕', '🌙', '🐶'],
  backgroundEmojiShare: 0.6,
  affinities: [],
  pair: {
    goodMorning: [
      { key: GUSTAVO, count: 298 },
      { key: LARISSA, count: 120 },
    ],
    goodNight: [
      { key: LARISSA, count: 310 },
      { key: GUSTAVO, count: 286 },
    ],
    loveWords: [
      { key: LARISSA, count: 640 },
      { key: GUSTAVO, count: 410 },
    ],
  },
};

/** Relatório de exemplo de conversa a dois (sem troféus que só fazem sentido em grupo, como "fantasma"). */
export const reportDupla: Report = buildReport(chat, [
  TROPHY_TAGARELA,
  TROPHY_LOCUTOR,
  TROPHY_FIGURINHA,
  TROPHY_CORUJA,
  TROPHY_MADRUGADOR,
  TROPHY_APAGADOR,
  TROPHY_PUXA_ASSUNTO,
  TROPHY_RELAMPAGO,
]);
