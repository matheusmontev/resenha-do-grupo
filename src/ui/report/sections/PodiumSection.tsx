import type { Report } from '../../../core/types.ts';
import { formatPercent, plural, share } from '../../format.ts';
import { personColor } from '../helpers.ts';
import { RankList } from '../RankList.tsx';
import { Section } from '../Section.tsx';

const PLACES = [
  { medal: '🥇', label: '1º lugar', className: 'podium-1' },
  { medal: '🥈', label: '2º lugar', className: 'podium-2' },
  { medal: '🥉', label: '3º lugar', className: 'podium-3' },
] as const;

/** Pódio (grupo): top 3 de mensagens + lista completa. Funciona com 2 pessoas ou com 50. */
export function PodiumSection({ report }: { report: Report }) {
  const { people, totals } = report.stats;
  const top = people.slice(0, 3);

  return (
    <Section id="podio" title="Pódio da falação" lead="Quem mais mandou mensagem no período. Sem recontagem.">
      <ol className="podium" aria-label="Pódio de quem mais mandou mensagem">
        {top.map((p, i) => {
          const place = PLACES[i]!;
          return (
            <li key={p.name} className={`podium-step ${place.className}`}>
              <span className="podium-medal" aria-hidden="true">
                {place.medal}
              </span>
              <span className="sr-only">{place.label}: </span>
              <span className="podium-name" title={p.name}>
                {p.name}
              </span>
              <span className="podium-count">{plural(p.messages, 'mensagem', 'mensagens')}</span>
              <span className="podium-share">
                {formatPercent(share(p.messages, totals.messages))} do total
              </span>
              <span className="podium-block" aria-hidden="true">
                {i + 1}
              </span>
            </li>
          );
        })}
      </ol>
      {people.length > 3 && (
        <>
          <h3 className="rsec-subtitle">Todo mundo</h3>
          <RankList
            label="Mensagens por pessoa"
            items={people.map((p, i) => ({
              id: p.name,
              name: p.name,
              value: p.messages,
              valueLabel: `${plural(p.messages, 'msg', 'msgs')} (${formatPercent(share(p.messages, totals.messages))})`,
              color: personColor(i),
            }))}
          />
        </>
      )}
    </Section>
  );
}
