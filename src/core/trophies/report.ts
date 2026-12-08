import type { ChatStats, Report } from '../types.ts';
import { computeProfiles } from './profiles.ts';
import { computeTrophies } from './trophies.ts';

/** Junta estatísticas, troféus e perfis num `Report`. Função pura e determinística. */
export function buildReport(stats: ChatStats): Report {
  const trophies = computeTrophies(stats);
  return { stats, trophies, profiles: computeProfiles(stats, trophies) };
}
