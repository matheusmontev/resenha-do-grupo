import { formatNumber, WEEKDAYS_LONG, WEEKDAYS_SHORT } from '../format.ts';
import './charts.css';

export interface HeatmapProps {
  /** Matriz [7][24]: dia da semana (0 = domingo) × hora. Linhas/colunas faltando contam como 0. */
  grid: number[][];
  /** Resumo para leitores de tela. */
  ariaLabel: string;
}

const CELL = 10;
const GAP = 1.2;
const HOUR_MARKS = [0, 6, 12, 18, 23];

/** Mapa de calor dia da semana × hora, em SVG. A cor fica mais forte onde a conversa ferve. */
export function Heatmap({ grid, ariaLabel }: HeatmapProps) {
  const cell = (d: number, h: number) => {
    const v = grid[d]?.[h] ?? 0;
    return Number.isFinite(v) && v > 0 ? v : 0;
  };
  let max = 0;
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) max = Math.max(max, cell(d, h));

  return (
    <figure className="chart heatmap">
      <div className="heatmap-grid">
        <div className="heatmap-days" aria-hidden="true">
          {WEEKDAYS_SHORT.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <svg
          className="heatmap-svg"
          role="img"
          aria-label={ariaLabel}
          viewBox={`0 0 ${24 * CELL} ${7 * CELL}`}
        >
          {WEEKDAYS_LONG.map((dayName, d) =>
            Array.from({ length: 24 }, (_, h) => {
              const v = cell(d, h);
              // Raiz quadrada: realça diferenças nos horários fracos sem apagar os fortes.
              const intensity = max > 0 ? Math.sqrt(v / max) : 0;
              return (
                <rect
                  key={`${d}-${h}`}
                  x={h * CELL + GAP / 2}
                  y={d * CELL + GAP / 2}
                  width={CELL - GAP}
                  height={CELL - GAP}
                  rx={1.5}
                  className={v > 0 ? 'heat-cell' : 'heat-cell heat-cell-empty'}
                  style={v > 0 ? { fillOpacity: 0.12 + 0.88 * intensity } : undefined}
                >
                  <title>{`${dayName}, ${h}h: ${formatNumber(v)} ${v === 1 ? 'mensagem' : 'mensagens'}`}</title>
                </rect>
              );
            }),
          )}
        </svg>
        <div className="heatmap-hours" aria-hidden="true">
          {HOUR_MARKS.map((h) => (
            <span key={h} style={{ left: `${((h + 0.5) / 24) * 100}%` }}>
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
    </figure>
  );
}
