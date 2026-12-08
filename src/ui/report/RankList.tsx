import { useId, useState } from 'react';
import { barPercent, finiteMax } from './helpers.ts';

export interface RankItem {
  /** Chave única. */
  id: string;
  name: string;
  value: number;
  valueLabel: string;
  /** Cor da barra (ex.: `personColor(i)`). */
  color?: string;
}

export interface RankListProps {
  items: RankItem[];
  /** Nome da lista para leitores de tela. */
  label: string;
  /** Quantos itens mostrar antes do botão "Ver todos" (padrão: 10). */
  limit?: number;
}

/**
 * Ranking com barras horizontais. Com muitos itens (grupo de 50 pessoas), mostra os primeiros e um botão
 * para abrir o resto. Nomes longos quebram linha; nada estoura a largura.
 */
export function RankList({ items, label, limit = 10 }: RankListProps) {
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  // Só esconde se sobrarem pelo menos 3 itens: esconder 1 ou 2 atrás de um botão não compensa.
  const collapsible = items.length > limit + 2;
  const shown = collapsible && !expanded ? items.slice(0, limit) : items;
  const max = finiteMax(items.map((i) => i.value));

  if (items.length === 0) return null;

  return (
    <div className="rank">
      <ol id={listId} className="rank-list" aria-label={label}>
        {shown.map((item, i) => (
          <li key={item.id} className="rank-item">
            <span className="rank-pos" aria-hidden="true">
              {i + 1}
            </span>
            <span className="rank-name">{item.name}</span>
            <span className="rank-value">{item.valueLabel}</span>
            <span className="rank-track" aria-hidden="true">
              <span
                className="rank-fill"
                style={{
                  width: `${barPercent(item.value, max)}%`,
                  background: item.color ?? 'var(--color-primary)',
                }}
              />
            </span>
          </li>
        ))}
      </ol>
      {collapsible && (
        <button
          type="button"
          className="btn btn-quiet rank-toggle"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? 'Mostrar menos' : `Ver todos (${items.length})`}
        </button>
      )}
    </div>
  );
}
