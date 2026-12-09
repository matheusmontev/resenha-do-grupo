/**
 * Insights em cards: cada troféu do relatório vira um `StoryCard` (9:16) para exportar em PDF.
 *
 * Puro e sem DOM. Usa só o que já está no `Report` como troféu (vencedor, empates, valor, frase): tudo isso já
 * vai para o link compartilhável (D1), então nada novo sai do relatório. Nunca lê `topWords` nem
 * `Profile.highlights`.
 *
 * O `StoryCard.id` é `'trofeus'` (a tela do story de troféus): o desenho não usa o id, só o conteúdo.
 */
import type { Report, Trophy } from '../types.ts';
import type { CardTone, StoryCard, StoryRow } from './image.ts';

/** Ordem dos tons dos cards de troféu (cores de fundo variadas, sem repetir em sequência). */
const TONE_ORDER: readonly CardTone[] = ['roxo', 'laranja', 'ciano', 'rosa', 'verde', 'amarelo'];

/** Linhas de quem ganhou: vencedor (e empatados) e o valor que decidiu o troféu. */
function rowsOf(trophy: Trophy): StoryRow[] {
  const rows: StoryRow[] = [{ emoji: '🏆', name: trophy.winner, value: 'vencedor(a)' }];
  for (const name of trophy.coWinners) {
    rows.push({ emoji: '🤝', name, value: 'empate' });
  }
  rows.push({ emoji: '📊', name: trophy.valueLabel, value: 'o que decidiu' });
  return rows;
}

/** Um card por troféu, na ordem do relatório. Função pura. */
export function buildTrophyCards(report: Report): StoryCard[] {
  return report.trophies.map((trophy, i) => ({
    id: 'trofeus',
    tone: TONE_ORDER[i % TONE_ORDER.length] ?? 'roxo',
    kicker: 'Troféu',
    emoji: trophy.emoji,
    title: trophy.title,
    subtitle: trophy.phrase,
    rows: rowsOf(trophy),
  }));
}
