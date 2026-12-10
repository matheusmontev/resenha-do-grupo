import { argMax } from '../format.ts';
import './charts.css';

export interface ColumnDatum {
  /** Rótulo curto embaixo da coluna ("fev", "seg"). */
  label: string;
  /** Linha extra embaixo do rótulo (ex.: o ano), opcional. */
  sub?: string;
  /** Nome completo para dica e tabela ("fevereiro de 2026"). */
  name: string;
  value: number;
  /** Valor formatado ("1.184 mensagens"). */
  valueLabel: string;
}

export interface ColumnChartProps {
  data: ColumnDatum[];
  /** Resumo do gráfico para leitores de tela. */
  ariaLabel: string;
  /** Cabeçalhos da tabela alternativa (só para leitores de tela). */
  tableHeaders: [string, string];
}

/** Quantos rótulos cabem sem encavalar (~12 por linha, mesmo em 360 px). */
const MAX_LABELS = 12;

/**
 * Gráfico de colunas em SVG próprio. As colunas esticam com a largura (o SVG não tem texto);
 * os rótulos ficam em HTML embaixo, então continuam legíveis em 360 px.
 */
export function ColumnChart({ data, ariaLabel, tableHeaders }: ColumnChartProps) {
  const n = Math.max(data.length, 1);
  // U3: valores não finitos viram coluna vazia e não entram no máximo nem no pico.
  const values = data.map((d) => (Number.isFinite(d.value) ? d.value : 0));
  const max = Math.max(0, ...values);
  const peak = max > 0 ? argMax(values) : -1;
  const step = Math.ceil(n / MAX_LABELS);

  return (
    <figure className="chart">
      <div className="col-chart">
        <svg
          className="col-chart-svg"
          role="img"
          aria-label={ariaLabel}
          viewBox={`0 0 ${n * 10} 100`}
          preserveAspectRatio="none"
        >
          <line className="chart-baseline" x1={0} x2={n * 10} y1={100} y2={100} />
          {data.map((d, i) => {
            const v = values[i]!;
            const h = max > 0 && v > 0 ? Math.max(1.5, (v / max) * 100) : 0;
            return (
              <rect
                key={`${d.label}-${i}`}
                className={i === peak ? 'chart-bar chart-bar-peak' : 'chart-bar'}
                x={i * 10 + 1.5}
                y={100 - h}
                width={7}
                height={h}
              >
                <title>{`${d.name}: ${d.valueLabel}`}</title>
              </rect>
            );
          })}
        </svg>
        <div
          className="col-chart-labels"
          style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
          aria-hidden="true"
        >
          {data.map((d, i) => (
            <span key={`${d.label}-${i}`} className={i === peak ? 'is-peak' : undefined}>
              {/* O mês aparece a cada `step` colunas; a linha do ano (`sub`) aparece SEMPRE que existir,
                  para nunca sumir a virada de ano (ex.: "jan / 2026" numa coluna pulada). */}
              {i % step === 0 ? d.label : d.sub ? ' ' : null}
              {d.sub && <small>{d.sub}</small>}
            </span>
          ))}
        </div>
      </div>
      {/* Tabela ignora `width`/`overflow`: o invólucro é que some, senão ela alarga a página. */}
      <div className="sr-only">
        <table>
          <thead>
            <tr>
              <th scope="col">{tableHeaders[0]}</th>
              <th scope="col">{tableHeaders[1]}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d, i) => (
              <tr key={`${d.label}-${i}`}>
                <th scope="row">{d.name}</th>
                <td>{d.valueLabel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
