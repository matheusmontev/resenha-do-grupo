/**
 * API pública de troféus, perfis e relatório (Tarefa 5). Código puro, sem DOM.
 * Detalhes das regras, do desempate e da privacidade: `README.md` desta pasta.
 */
export { ARCHETYPES } from './archetypes.ts';
export { TROPHIES, type TrophyDef, type TrophyScope } from './catalog.ts';
export { FAVORITE_WORD_LABEL, computeProfiles } from './profiles.ts';
export { compareCanonical } from './rank.ts';
export { buildReport } from './report.ts';
export { MAX_SHARED_WINNERS, computeTrophies } from './trophies.ts';
