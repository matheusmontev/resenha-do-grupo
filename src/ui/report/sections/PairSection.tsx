import type { Report } from '../../../core/types.ts';
import { formatMinutes, formatNumber } from '../../format.ts';
import { countOf, personColor } from '../helpers.ts';
import { Section } from '../Section.tsx';

interface DuelRow {
  label: string;
  emoji: string;
  /** Valores de A e B; `null` = sem dado (ex.: nunca respondeu). */
  a: number | null;
  b: number | null;
  format: (v: number) => string;
  /** `less` quando o menor valor vence (tempo de resposta). */
  better?: 'more' | 'less';
}

/**
 * Fatia da barra que fica com a pessoa A (0 a 1), ou `null` quando não há comparação possível
 * (os dois lados sem dado, ou um sem dado e o outro com 0): aí a barra fica vazia.
 * Sem dado de um lado e valor positivo do outro, o outro fica com tudo;
 * em "menos é melhor" (tempo de resposta), quem é mais rápido fica com a fatia maior.
 */
function leftShare(row: DuelRow): number | null {
  // U3: valor não finito conta como "sem dado" (e aparece como "—").
  const a = row.a !== null && Number.isFinite(row.a) && row.a >= 0 ? row.a : null;
  const b = row.b !== null && Number.isFinite(row.b) && row.b >= 0 ? row.b : null;
  if (a === null && b === null) return null;
  if (a === null) return b! > 0 ? 0 : null;
  if (b === null) return a > 0 ? 1 : null;
  const total = a + b;
  if (total === 0) return 0.5;
  return row.better === 'less' ? b / total : a / total;
}

/** Conversa a dois: as duas pessoas lado a lado, métrica por métrica. Substitui o pódio. */
export function PairSection({ report }: { report: Report }) {
  const { stats } = report;
  const [a, b] = stats.people;
  if (!a || !b) return null;
  const pair = stats.pair;

  const rows: DuelRow[] = [
    { label: 'Mensagens', emoji: '💬', a: a.messages, b: b.messages, format: formatNumber },
    {
      label: 'Puxou conversa',
      emoji: '🔔',
      a: pair ? countOf(pair.starts, a.name) : a.conversationStarts,
      b: pair ? countOf(pair.starts, b.name) : b.conversationStarts,
      format: formatNumber,
    },
  ];
  if (pair) {
    rows.push(
      {
        label: 'Bom dia',
        emoji: '☀️',
        a: countOf(pair.goodMorning, a.name),
        b: countOf(pair.goodMorning, b.name),
        format: formatNumber,
      },
      {
        label: 'Boa noite',
        emoji: '🌙',
        a: countOf(pair.goodNight, a.name),
        b: countOf(pair.goodNight, b.name),
        format: formatNumber,
      },
      {
        label: 'Carinho',
        emoji: '💕',
        a: countOf(pair.loveWords, a.name),
        b: countOf(pair.loveWords, b.name),
        format: formatNumber,
      },
    );
  }
  rows.push(
    {
      label: 'Tempo de resposta',
      emoji: '⏱️',
      a: a.medianReplyMinutes,
      b: b.medianReplyMinutes,
      format: formatMinutes,
      better: 'less',
    },
    { label: 'Áudios', emoji: '🎙️', a: a.media.audio, b: b.media.audio, format: formatNumber },
    { label: 'Figurinhas', emoji: '🃏', a: a.media.sticker, b: b.media.sticker, format: formatNumber },
    { label: 'Risadas', emoji: '😂', a: a.laughs, b: b.laughs, format: formatNumber },
    { label: 'Emojis', emoji: '✨', a: a.emojis, b: b.emojis, format: formatNumber },
  );

  const colorA = personColor(0);
  const colorB = personColor(1);

  return (
    <Section
      id="frente-a-frente"
      title="Frente a frente"
      lead="Duas pessoas, uma conversa e um placar honesto."
    >
      <div className="duel-head" aria-hidden="true">
        <span className="duel-person" style={{ borderColor: colorA }}>
          {a.name}
        </span>
        <span className="duel-vs">×</span>
        <span className="duel-person duel-person-b" style={{ borderColor: colorB }}>
          {b.name}
        </span>
      </div>
      <dl className="duel">
        {rows.map((row) => {
          const shareA = leftShare(row);
          const text = (name: string, v: number | null) =>
            v === null ? `${name}: nunca respondeu` : `${name}: ${row.format(v)}`;
          return (
            <div key={row.label} className="duel-row">
              <dt className="duel-label">
                <span aria-hidden="true">{row.emoji}</span> {row.label}
              </dt>
              <dd className="duel-values">
                <span className="duel-value">
                  <span className="sr-only">{text(a.name, row.a)}</span>
                  <span aria-hidden="true">{row.a === null ? '—' : row.format(row.a)}</span>
                </span>
                {shareA === null ? (
                  <span className="duel-bar duel-bar-empty" aria-hidden="true" />
                ) : (
                  <span className="duel-bar" aria-hidden="true">
                    <span className="duel-bar-a" style={{ width: `${shareA * 100}%`, background: colorA }} />
                    <span className="duel-bar-b" style={{ background: colorB }} />
                  </span>
                )}
                <span className="duel-value duel-value-b">
                  <span className="sr-only">{text(b.name, row.b)}</span>
                  <span aria-hidden="true">{row.b === null ? '—' : row.format(row.b)}</span>
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </Section>
  );
}
