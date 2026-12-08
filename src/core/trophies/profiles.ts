/**
 * `computeProfiles`: um perfil por pessoa, na ordem de `stats.people`.
 *
 * Destaques (nesta ordem; cada um é omitido quando o dado não existe ou não é finito):
 * Mensagens · Horário nobre · Dia favorito · Emoji favorito · Palavra favorita · Tempo de resposta ·
 * Risadas · Maior sequência · Na conversa desde.
 *
 * "Palavra favorita" vem de `topWords` e **nunca vai para o link** (D1). O link (Tarefa 8) recalcula os
 * perfis com `topWords: []`; aí esse destaque simplesmente some, sem deixar buraco.
 */
import type { ChatStats, PersonStats, Profile, Trophy } from '../types.ts';
import { assignArchetypes } from './archetypes.ts';
import { buildContext, perMessage } from './context.ts';
import {
  WEEKDAY_NAMES,
  formatDate,
  formatInteger,
  formatMinutes,
  formatPercent,
  isValidDate,
  plural,
  valid,
} from './format.ts';

/** Rótulo do destaque derivado de palavras (fica fora do link, D1). */
export const FAVORITE_WORD_LABEL = 'Palavra favorita';

/** Índice do maior valor (empate → o menor índice); `null` se tudo é 0 ou não há valor finito. */
function peakIndex(values: readonly number[]): number | null {
  let best: number | null = null;
  values.forEach((v, i) => {
    if (!Number.isFinite(v) || v <= 0) return;
    if (best === null || v > values[best]!) best = i;
  });
  return best;
}

export function highlightsOf(p: PersonStats, stats: ChatStats): Profile['highlights'] {
  const out: Profile['highlights'] = [];
  const add = (label: string, value: string | null) => {
    if (value !== null) out.push({ label, value });
  };

  const messages = valid(p.messages);
  add('Mensagens', Number.isFinite(messages) ? formatInteger(messages) : null);
  // Só as 24 horas válidas (0h–23h): posições extras de um array inválido não viram "24h".
  const hour = peakIndex(p.byHour.slice(0, 24));
  add('Horário nobre', hour === null ? null : `${hour}h`);
  const day = peakIndex(p.byWeekday.slice(0, 7));
  add('Dia favorito', day === null ? null : (WEEKDAY_NAMES[day] ?? null));
  const emoji = p.topEmojis[0];
  add('Emoji favorito', emoji && emoji.key && valid(emoji.count) > 0 ? emoji.key : null);
  add(FAVORITE_WORD_LABEL, p.topWords[0]?.key || null);
  const reply = p.medianReplyMinutes === null ? Number.NaN : valid(p.medianReplyMinutes);
  add('Tempo de resposta', Number.isFinite(reply) ? formatMinutes(reply) : null);
  // Taxa positiva abaixo de 0,5% aparece como "menos de 1%" (nunca "0%" para quem riu).
  const laughRate = valid(p.laughRate);
  add(
    'Risadas',
    // Mesma guarda do troféu: risadas acima de `messages` é dado impossível (não vira "40%").
    valid(p.laughs) > 0 && Number.isFinite(perMessage(p, p.laughs)) && laughRate > 0 && laughRate <= 1
      ? `${formatPercent(laughRate)} das mensagens`
      : null,
  );
  const streak = valid(p.longestStreakDays);
  add('Maior sequência', streak >= 2 ? plural(streak, 'dia seguido', 'dias seguidos') : null);
  add(
    stats.isGroup ? 'No grupo desde' : 'Na conversa desde',
    isValidDate(p.firstMessageAt) ? formatDate(p.firstMessageAt) : null,
  );
  return out;
}

/** Perfis na ordem de `stats.people`. `trophyIds` = troféus ganhos ou empatados, na ordem de `trophies`. */
export function computeProfiles(stats: ChatStats, trophies: readonly Trophy[]): Profile[] {
  const archetypes = assignArchetypes(buildContext(stats));
  return stats.people.map((p) => {
    const archetype = archetypes.get(p.name);
    if (!archetype) throw new Error(`computeProfiles: sem arquétipo para ${JSON.stringify(p.name)}`);
    return {
      name: p.name,
      archetype: { ...archetype },
      highlights: highlightsOf(p, stats),
      trophyIds: trophies.filter((t) => t.winner === p.name || t.coWinners.includes(p.name)).map((t) => t.id),
    };
  });
}
