import type { Report } from '../../../core/types.ts';
import {
  formatDateTime,
  formatHours,
  formatIsoDay,
  formatNumber,
  plural,
  weekdayOfIsoDay,
} from '../../format.ts';
import { finiteMax, joinNames } from '../helpers.ts';
import { Section } from '../Section.tsx';

interface Milestone {
  emoji: string;
  title: string;
  value: string;
  detail: string;
}

/** Marcos: maior sequência, dia mais movimentado, maior silêncio, apagadas/editadas e entra-e-sai do grupo. */
export function MilestonesSection({ report }: { report: Report }) {
  const { stats } = report;
  const { longestStreak, busiestDay, longestSilence, totals, events } = stats;

  // Quem mais apagou, com todos os empatados.
  const maxDeleted = finiteMax(stats.people.map((p) => p.deleted));
  const topDeleters =
    maxDeleted > 0 ? stats.people.filter((p) => p.deleted === maxDeleted).map((p) => p.name) : [];
  const weekday = weekdayOfIsoDay(busiestDay.date);

  const items: Milestone[] = [
    {
      emoji: '🔥',
      title: 'Maior sequência',
      value: plural(longestStreak.days, 'dia seguido', 'dias seguidos'),
      detail:
        longestStreak.days > 1
          ? `De ${formatIsoDay(longestStreak.start)} a ${formatIsoDay(longestStreak.end)}, sem pular um dia.`
          : `Em ${formatIsoDay(longestStreak.start)}.`,
    },
    {
      emoji: '📅',
      title: 'Dia mais movimentado',
      value: plural(busiestDay.count, 'mensagem', 'mensagens'),
      detail: `${formatIsoDay(busiestDay.date)}${weekday ? `, ${weekday}` : ''}. O que será que aconteceu?`,
    },
    {
      emoji: '🤫',
      title: 'Maior silêncio',
      value: formatHours(longestSilence.hours),
      detail:
        longestSilence.hours > 0
          ? `De ${formatDateTime(longestSilence.start)} até ${formatDateTime(longestSilence.end)}.`
          : 'Ninguém deixou a conversa esfriar nem por um minuto.',
    },
    {
      emoji: '🫣',
      title: 'Mensagens apagadas',
      value: formatNumber(totals.deleted),
      detail:
        topDeleters.length === 1
          ? `Quem mais apagou: ${topDeleters[0]} (${formatNumber(maxDeleted)}).`
          : topDeleters.length > 1
            ? `Empate entre ${joinNames(topDeleters)}, com ${formatNumber(maxDeleted)} cada.`
            : 'Ninguém se arrependeu de nada. Ou disfarçou bem.',
    },
    {
      emoji: '✏️',
      title: 'Mensagens editadas',
      value: formatNumber(totals.edited),
      detail: totals.edited > 0 ? 'Revisão depois de enviar também conta.' : 'Tudo saiu certo de primeira.',
    },
  ];

  if (stats.isGroup) {
    const arrivals = events.joined + events.added;
    const departures = events.left + events.removed;
    const movements = arrivals + departures + events.renamed;
    if (movements > 0) {
      const parts = [
        arrivals > 0 ? plural(arrivals, 'entrada', 'entradas') : null,
        departures > 0 ? plural(departures, 'saída', 'saídas') : null,
        events.renamed > 0 ? plural(events.renamed, 'troca de nome', 'trocas de nome') : null,
      ].filter((p): p is string => p !== null);
      items.push({
        emoji: '🚪',
        title: 'Entra e sai',
        // Conta também as trocas de nome: só renomear não pode aparecer como "0".
        value: plural(movements, 'movimentação', 'movimentações'),
        detail: `${parts.join(', ')}.`,
      });
    }
  }

  return (
    <Section id="marcos" title="Marcos" lead="Os recordes que ninguém pediu, mas todo mundo vai querer ver.">
      <ul className="milestones">
        {items.map((m) => (
          <li key={m.title} className="milestone sticker">
            <span className="milestone-emoji" aria-hidden="true">
              {m.emoji}
            </span>
            <h3 className="milestone-title">{m.title}</h3>
            <p className="milestone-value">{m.value}</p>
            <p className="milestone-detail">{m.detail}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
