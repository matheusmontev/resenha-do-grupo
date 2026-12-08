import { formatNumber, WEEKDAYS_LONG, WEEKDAYS_SHORT } from '../format.ts';
import './charts.css';

export interface HeatmapProps {
  /**
   * Matriz [7][24]: dia da semana (0 = domingo) × hora. Linhas/colunas faltando contam como 0;
   * valor não finito ou negativo é "sem dado" (célula vazia, "—" na tabela) e fica fora do máximo.
   */
  grid: number[][];
  /** Resumo para leitores de tela. */
  ariaLabel: string;
}

/** Célula mais alta que larga: em 360 px cada linha fica com ~14 px, o bastante para o rótulo do dia. */
const CELL_W = 10;
const CELL_H = 14;
const GAP = 1.2;
const HOUR_MARKS = [0, 6, 12, 18, 23];
const HOURS = Array.from({ length: 24 }, (_, h) => h);

const msgs = (v: number) => `${formatNumber(v)} ${v === 1 ? 'mensagem' : 'mensagens'}`;

/**
 * Mapa de calor dia da semana × hora, em SVG. A cor fica mais forte onde a conversa ferve.
 * Os rótulos dos dias ficam posicionados em % da altura do SVG, então ficam alinhados às linhas em
 * qualquer largura. Abaixo, uma tabela dia × hora expansível dá acesso a todos os valores pelo teclado.
 */
export function Heatmap({ grid, ariaLabel }: HeatmapProps) {
  /** Valor da célula; `null` = dado inválido (não finito ou negativo), mostrado como "—". */
  const raw = (d: number, h: number): number | null => {
    const v = grid[d]?.[h] ?? 0;
    return Number.isFinite(v) && v >= 0 ? v : null;
  };
  const cell = (d: number, h: number) => raw(d, h) ?? 0;
  let max = 0;
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) max = Math.max(max, cell(d, h));

  return (
    <figure className="chart heatmap">
      <div className="heatmap-grid">
        <div className="heatmap-days" aria-hidden="true">
          {WEEKDAYS_SHORT.map((day, d) => (
            <span key={day} style={{ top: `${((d + 0.5) / 7) * 100}%` }}>
              {day}
            </span>
          ))}
        </div>
        <svg
          className="heatmap-svg"
          role="img"
          aria-label={ariaLabel}
          viewBox={`0 0 ${24 * CELL_W} ${7 * CELL_H}`}
        >
          {WEEKDAYS_LONG.map((dayName, d) =>
            HOURS.map((h) => {
              const v = cell(d, h);
              // Raiz quadrada: realça diferenças nos horários fracos sem apagar os fortes.
              const intensity = max > 0 ? Math.sqrt(v / max) : 0;
              return (
                <rect
                  key={`${d}-${h}`}
                  x={h * CELL_W + GAP / 2}
                  y={d * CELL_H + GAP / 2}
                  width={CELL_W - GAP}
                  height={CELL_H - GAP}
                  rx={1.5}
                  className={v > 0 ? 'heat-cell' : 'heat-cell heat-cell-empty'}
                  style={v > 0 ? { fillOpacity: 0.12 + 0.88 * intensity } : undefined}
                >
                  <title>{`${dayName}, ${h}h: ${raw(d, h) === null ? 'sem dado' : msgs(v)}`}</title>
                </rect>
              );
            }),
          )}
        </svg>
        <div className="heatmap-hours" aria-hidden="true">
          {HOUR_MARKS.map((h) => (
            <span
              key={h}
              className={h === 0 ? 'is-first' : h === 23 ? 'is-last' : undefined}
              style={{ left: `${((h + 0.5) / 24) * 100}%` }}
            >
              {h}h
            </span>
          ))}
        </div>
      </div>
      <figcaption className="heatmap-legend" aria-hidden="true">
        <span>menos</span>
        <span className="heatmap-legend-scale" />
        <span>mais mensagens</span>
      </figcaption>
      <details className="chart-table">
        <summary>Ver a tabela dia × hora</summary>
        <div className="chart-table-scroll" tabIndex={0} role="region" aria-label="Mensagens por dia e hora">
          <table>
            <caption className="sr-only">
              Mensagens por dia da semana (linhas) e hora do dia (colunas)
            </caption>
            <thead>
              <tr>
                <th scope="col">Dia</th>
                {HOURS.map((h) => (
                  <th key={h} scope="col">
                    {h}h
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {WEEKDAYS_LONG.map((dayName, d) => (
                <tr key={dayName}>
                  <th scope="row">{dayName}</th>
                  {HOURS.map((h) => (
                    <td key={h}>{formatNumber(raw(d, h) ?? Number.NaN)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
