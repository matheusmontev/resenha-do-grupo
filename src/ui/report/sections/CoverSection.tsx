import type { CSSProperties } from 'react';
import type { Report } from '../../../core/types.ts';
import { formatDate, formatNumber, plural } from '../../format.ts';
import { displayTitle, joinNames } from '../helpers.ts';

/** Capa: título, tipo de conversa, período e totais. É a única seção com `<h1>`. */
export function CoverSection({ report }: { report: Report }) {
  const { stats } = report;
  const { totals, range } = stats;
  const title = displayTitle(stats);
  const names = stats.people.map((p) => p.name);

  const facts: { value: string; label: string }[] = [
    { value: formatNumber(totals.words), label: totals.words === 1 ? 'palavra' : 'palavras' },
    { value: formatNumber(totals.media), label: totals.media === 1 ? 'mídia' : 'mídias' },
    { value: formatNumber(totals.emojis), label: totals.emojis === 1 ? 'emoji' : 'emojis' },
    {
      value: formatNumber(totals.activeDays),
      label: totals.activeDays === 1 ? 'dia com conversa' : 'dias com conversa',
    },
  ];
  if (stats.isGroup) {
    facts.unshift({
      value: formatNumber(totals.participants),
      label: totals.participants === 1 ? 'pessoa falando' : 'pessoas falando',
    });
  }

  return (
    <section className="rsec cover" data-section="capa" aria-labelledby="secao-capa">
      <p className="cover-kind">
        {stats.isGroup ? 'Retrospectiva do grupo' : 'Retrospectiva da conversa a dois'}
      </p>
      <h1 id="secao-capa" className="cover-title" tabIndex={-1}>
        {title}
      </h1>
      {!stats.isGroup && names.length > 0 && <p className="cover-pair">{joinNames(names)}</p>}
      <p className="cover-period">
        De {formatDate(range.start)} a {formatDate(range.end)}, {plural(range.days, 'dia', 'dias')} de papo.
      </p>
      <p className="cover-headline">
        {/* `--chars` encolhe o número quando ele é longo, para nunca quebrar no meio. */}
        <span
          className="cover-big"
          style={{ '--chars': formatNumber(totals.messages).length } as CSSProperties}
        >
          {formatNumber(totals.messages)}
        </span>
        <span className="cover-big-label">{totals.messages === 1 ? 'mensagem' : 'mensagens'}</span>
      </p>
      <dl className="cover-facts">
        {facts.map((f) => (
          <div key={f.label} className="cover-fact" style={{ '--chars': f.value.length } as CSSProperties}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
