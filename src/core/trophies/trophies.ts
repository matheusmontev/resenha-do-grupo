/**
 * `computeTrophies`: aplica o catálogo (`catalog.ts`) ao `ChatStats`.
 *
 * Regras gerais (valem para todos os troféus):
 * - troféu `grupo` não sai em conversa a dois, e troféu `dupla` não sai em grupo;
 * - só concorre quem tem valor finito e ≥ 0 (exceto troféus `signed`, como datas); `metric` devolve
 *   `null` para quem não se aplica, e um campo inválido (fora do contrato) tira só aquela pessoa (T2);
 * - precisa de pelo menos 2 pessoas concorrendo;
 * - o valor vencedor precisa passar no mínimo do troféu (`qualifies`) — ex.: todo mundo com 0 áudios
 *   não gera "Podcast Não Autorizado";
 * - se **todo mundo** que concorre empatou, ninguém se destacou: o troféu fica de fora;
 * - se o empate tiver mais de `MAX_SHARED_WINNERS` pessoas, também fica de fora (troféu dividido demais);
 * - empate: vencedor e `coWinners` pela ordem canônica de `rank.ts`.
 */
import type { ChatStats, Trophy } from '../types.ts';
import { TROPHIES, type TrophyDef } from './catalog.ts';
import { buildContext, type ChatContext } from './context.ts';
import { pickBest, type Contender } from './rank.ts';

/** Máximo de pessoas dividindo um troféu (vencedor + `coWinners`). */
export const MAX_SHARED_WINNERS = 5;

function appliesTo(def: TrophyDef, isGroup: boolean): boolean {
  return def.scope === 'ambos' || def.scope === (isGroup ? 'grupo' : 'dupla');
}

function award(def: TrophyDef, ctx: ChatContext): Trophy | null {
  const contenders: Contender[] = [];
  for (const person of ctx.people) {
    const value = def.metric(person, ctx);
    if (value === null || !Number.isFinite(value) || (!def.signed && value < 0)) continue;
    contenders.push({ person, value });
  }
  if (contenders.length < 2) return null;
  const podium = pickBest(contenders, def.direction ?? 'max');
  if (!podium) return null;
  const [winner, ...coWinners] = podium.winners;
  if (!winner) return null;
  if (podium.winners.length === contenders.length) return null;
  if (podium.winners.length > MAX_SHARED_WINNERS) return null;
  if (!def.qualifies(podium.value, ctx)) return null;

  const pool = { total: contenders.reduce((acc, c) => acc + c.value, 0), count: contenders.length };
  const phrase = def.phrases[def.level(podium.value, ctx, pool)];
  return {
    id: def.id,
    emoji: def.emoji,
    title: def.title,
    winner: winner.name,
    coWinners: coWinners.map((p) => p.name),
    value: podium.value,
    valueLabel: def.label(podium.value),
    phrase: phrase({ words: ctx.words, value: podium.value }),
  };
}

/** Troféus concedidos, na ordem do catálogo. Função pura e determinística. */
export function computeTrophies(stats: ChatStats): Trophy[] {
  const ctx = buildContext(stats);
  return TROPHIES.filter((def) => appliesTo(def, ctx.isGroup)).flatMap((def) => award(def, ctx) ?? []);
}
