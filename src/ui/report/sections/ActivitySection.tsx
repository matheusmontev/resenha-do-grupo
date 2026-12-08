import type { Report } from '../../../core/types.ts';
import { ColumnChart } from '../../charts/ColumnChart.tsx';
import { Heatmap } from '../../charts/Heatmap.tsx';
import {
  formatHour,
  formatMonthLong,
  formatMonthShort,
  monthYear,
  plural,
  WEEKDAYS_LONG,
  WEEKDAYS_SHORT,
} from '../../format.ts';
import { hourTotals, peakIndex } from '../helpers.ts';
import { Section } from '../Section.tsx';

const msgs = (n: number) => plural(n, 'mensagem', 'mensagens');

/** Ritmo: mensagens por mês, por dia da semana e mapa de calor dia × hora. */
export function ActivitySection({ report }: { report: Report }) {
  const { byMonth, byWeekday, heatmap } = report.stats;

  const months = byMonth.map((m, i) => ({
    label: formatMonthShort(m.key),
    // O ano aparece embaixo do 1º mês e de cada janeiro.
    sub: i === 0 || m.key.endsWith('-01') ? monthYear(m.key) : undefined,
    name: formatMonthLong(m.key),
    value: m.count,
    valueLabel: msgs(m.count),
  }));
  // Só existe pico com pelo menos 1 mensagem: tudo zerado não vira "dia preferido: domingo".
  const peakMonth = byMonth[peakIndex(byMonth.map((m) => m.count))];

  const weekdays = WEEKDAYS_SHORT.map((label, d) => ({
    label,
    name: WEEKDAYS_LONG[d]!,
    value: byWeekday[d] ?? 0,
    valueLabel: msgs(byWeekday[d] ?? 0),
  }));
  const peakDay = peakIndex(weekdays.map((d) => d.value));

  const hours = hourTotals(heatmap);
  const peakHour = peakIndex(hours);
  let peakCell = { d: 0, h: 0, v: 0 };
  heatmap.forEach((row, d) =>
    row.forEach((v, h) => {
      if (Number.isFinite(v) && v > peakCell.v) peakCell = { d, h, v };
    }),
  );

  return (
    <Section
      id="ritmo"
      title="Ritmo da conversa"
      lead="Quando o papo esquenta e quando a conversa dá uma esfriada."
    >
      <div className="rsec-block">
        <h3 className="rsec-subtitle">Mês a mês</h3>
        {peakMonth && (
          <p className="rsec-note">
            O mês mais agitado foi <strong>{formatMonthLong(peakMonth.key)}</strong>, com{' '}
            {msgs(peakMonth.count)}.
          </p>
        )}
        <ColumnChart
          data={months}
          tableHeaders={['Mês', 'Mensagens']}
          ariaLabel={
            peakMonth
              ? `Mensagens por mês, ${months.length} ${months.length === 1 ? 'mês' : 'meses'}. Pico em ${formatMonthLong(peakMonth.key)}, com ${msgs(peakMonth.count)}.`
              : `Mensagens por mês, ${months.length} ${months.length === 1 ? 'mês' : 'meses'}, sem mensagens registradas.`
          }
        />
      </div>

      <div className="rsec-grid-2">
        <div className="rsec-block">
          <h3 className="rsec-subtitle">Dia da semana</h3>
          {peakDay >= 0 && (
            <p className="rsec-note">
              Dia preferido: <strong>{WEEKDAYS_LONG[peakDay]}</strong>.
            </p>
          )}
          <ColumnChart
            data={weekdays}
            tableHeaders={['Dia da semana', 'Mensagens']}
            ariaLabel={
              peakDay >= 0
                ? `Mensagens por dia da semana. O dia com mais mensagens é ${WEEKDAYS_LONG[peakDay]}, com ${msgs(weekdays[peakDay]!.value)}.`
                : 'Mensagens por dia da semana: sem dados.'
            }
          />
        </div>

        <div className="rsec-block">
          <h3 className="rsec-subtitle">Dia × hora</h3>
          {peakHour >= 0 && (
            <p className="rsec-note">
              Horário nobre: <strong>{formatHour(peakHour)}</strong>.
            </p>
          )}
          <Heatmap
            grid={heatmap}
            ariaLabel={
              peakCell.v > 0
                ? `Mapa de calor de mensagens por dia da semana e hora. O momento mais movimentado é ${WEEKDAYS_LONG[peakCell.d]} às ${formatHour(peakCell.h)}, com ${msgs(peakCell.v)}.`
                : 'Mapa de calor de mensagens por dia da semana e hora: sem dados.'
            }
          />
        </div>
      </div>
    </Section>
  );
}
