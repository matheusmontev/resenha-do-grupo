/**
 * Monta as telas do story a partir do `Report` (sem DOM). Cada tela vira um `StoryCard`, que é desenhado
 * tanto em HTML (`StoryViewer`) quanto no card PNG (`drawCard`).
 *
 * Privacidade (D1): usa só números, nomes, emojis, o título da conversa e títulos de troféus/arquétipos.
 * NUNCA lê `topWords`, `Profile.highlights` (podem vir de palavras), frases/descrições nem texto de mensagens.
 */
import type { Report } from '../../core/types.ts';
import type { StoryCard, StoryRow } from '../../core/share/image.ts';
import {
  WEEKDAYS_LONG,
  formatDate,
  formatHour,
  formatHours,
  formatIsoDay,
  formatNumber,
  formatPercent,
  plural,
  share,
} from '../format.ts';
import { displayTitle, hourTotals, joinNames, peakIndex } from '../report/helpers.ts';

const MEDALS = ['🥇', '🥈', '🥉'] as const;
/** Máximo de linhas por tela (o resto vira "+N"): 4 linhas altas ainda cabem no card 1080 × 1920. */
const MAX_ROWS = 4;

function limitRows(
  rows: StoryRow[],
  max: number,
  noun: (n: number) => string,
): { rows: StoryRow[]; more?: string } {
  if (rows.length <= max) return { rows };
  const hidden = rows.length - (max - 1);
  return { rows: rows.slice(0, max - 1), more: `+${noun(hidden)}` };
}

function cover(report: Report): StoryCard {
  const { stats } = report;
  const { totals, range } = stats;
  const rows: StoryRow[] = [];
  if (stats.isGroup) {
    rows.push({ emoji: '👥', name: formatNumber(totals.participants), value: 'pessoas falando' });
  }
  rows.push(
    {
      emoji: '📅',
      name: formatNumber(totals.activeDays),
      value: totals.activeDays === 1 ? 'dia com conversa' : 'dias com conversa',
    },
    { emoji: '😂', name: formatNumber(totals.emojis), value: totals.emojis === 1 ? 'emoji' : 'emojis' },
  );
  return {
    id: 'capa',
    tone: 'roxo',
    kicker: stats.isGroup ? 'Retrospectiva do grupo' : 'Retrospectiva da conversa a dois',
    emoji: stats.isGroup ? '🎉' : '💬',
    title: displayTitle(stats),
    subtitle: stats.isGroup
      ? `${formatDate(range.start)} a ${formatDate(range.end)}`
      : `${joinNames(stats.people.map((p) => p.name))} · ${formatDate(range.start)} a ${formatDate(range.end)}`,
    big: { value: formatNumber(totals.messages), label: totals.messages === 1 ? 'mensagem' : 'mensagens' },
    rows,
  };
}

function podium(report: Report): StoryCard {
  const { people, totals, isGroup } = report.stats;
  const rows = people.slice(0, 3).map((p, i) => ({
    emoji: MEDALS[i] ?? '🏅',
    name: p.name,
    value: plural(p.messages, 'mensagem', 'mensagens'),
    detail: `${formatPercent(share(p.messages, totals.messages))} do total`,
  }));
  const hidden = people.length - rows.length;
  return {
    id: 'podio',
    tone: 'laranja',
    kicker: isGroup ? 'Pódio da falação' : 'Frente a frente',
    emoji: isGroup ? '🏆' : '🥊',
    title: isGroup ? 'Quem mais falou' : 'Quem falou mais',
    rows,
    more: hidden > 0 ? `+${plural(hidden, 'pessoa', 'pessoas')} na resenha` : undefined,
  };
}

function trophies(report: Report): StoryCard {
  const all = report.trophies.map((t) => ({
    emoji: t.emoji,
    name: t.title,
    value: t.coWinners.length > 0 ? `${t.winner} e mais ${t.coWinners.length}` : t.winner,
    detail: t.valueLabel,
  }));
  const { rows, more } = limitRows(all, MAX_ROWS, (n) => plural(n, 'troféu', 'troféus'));
  return {
    id: 'trofeus',
    tone: 'amarelo',
    kicker: 'Troféus',
    emoji: '🏅',
    title: all.length > 0 ? 'E os prêmios vão para…' : 'Nenhum troféu desta vez',
    subtitle: all.length > 0 ? undefined : 'Faltou conversa para disputar os prêmios.',
    rows,
    more,
  };
}

function hours(report: Report): StoryCard {
  const { stats } = report;
  const byHour = hourTotals(stats.heatmap);
  const peakHour = peakIndex(byHour);
  const peakDay = peakIndex(stats.byWeekday);
  const night = stats.people.reduce(
    (sum, p) => sum + (Number.isFinite(p.nightMessages) ? p.nightMessages : 0),
    0,
  );
  const early = stats.people.reduce(
    (sum, p) => sum + (Number.isFinite(p.earlyMessages) ? p.earlyMessages : 0),
    0,
  );
  const rows: StoryRow[] = [];
  if (peakDay >= 0) {
    rows.push({
      emoji: '📆',
      name: WEEKDAYS_LONG[peakDay] ?? '',
      value: 'o dia mais animado',
      detail: plural(stats.byWeekday[peakDay] ?? 0, 'mensagem', 'mensagens'),
    });
  }
  rows.push(
    { emoji: '🌙', name: plural(night, 'mensagem', 'mensagens'), value: 'na madrugada (0h às 5h)' },
    { emoji: '🌅', name: plural(early, 'mensagem', 'mensagens'), value: 'cedinho (5h às 9h)' },
  );
  return {
    id: 'horarios',
    tone: 'ciano',
    kicker: 'Horários',
    emoji: '⏰',
    title: peakHour >= 0 ? `Horário nobre: ${formatHour(peakHour)}` : 'Sem horário nobre',
    bars: {
      values: byHour,
      labels: byHour.map((_, h) => (h % 6 === 0 ? formatHour(h) : '')),
      peak: peakHour,
      description:
        peakHour >= 0
          ? `Mensagens por hora do dia; o pico é às ${formatHour(peakHour)}, com ${plural(byHour[peakHour] ?? 0, 'mensagem', 'mensagens')}.`
          : 'Mensagens por hora do dia.',
    },
    rows,
  };
}

function profiles(report: Report): StoryCard {
  const all = report.profiles.map((p) => ({
    emoji: p.archetype.emoji,
    name: p.name,
    value: p.archetype.title,
    detail: p.trophyIds.length > 0 ? plural(p.trophyIds.length, 'troféu', 'troféus') : undefined,
  }));
  const { rows, more } = limitRows(all, MAX_ROWS, (n) => plural(n, 'pessoa', 'pessoas'));
  return {
    id: 'perfis',
    tone: 'rosa',
    kicker: report.stats.isGroup ? 'Quem é quem' : 'Os dois',
    emoji: '🪪',
    title: report.stats.isGroup ? 'Cada um no seu papel' : 'Cada um do seu jeito',
    rows,
    more,
  };
}

function closing(report: Report): StoryCard {
  const { stats } = report;
  const rows: StoryRow[] = [
    {
      emoji: '🔥',
      name: plural(stats.longestStreak.days, 'dia seguido', 'dias seguidos'),
      value: 'a maior sequência de conversa',
    },
    {
      emoji: '📈',
      name: plural(stats.busiestDay.count, 'mensagem', 'mensagens'),
      value: 'no dia mais agitado',
      detail: formatIsoDay(stats.busiestDay.date),
    },
    {
      emoji: '🤫',
      name: formatHours(stats.longestSilence.hours),
      value: 'o maior silêncio',
    },
  ];
  return {
    id: 'encerramento',
    tone: 'verde',
    kicker: 'Fim da resenha',
    emoji: '👋',
    title: 'Até a próxima resenha!',
    big: {
      value: formatNumber(stats.range.days),
      label: stats.range.days === 1 ? 'dia de papo' : 'dias de papo',
    },
    rows,
  };
}

/** As 6 telas do story, nesta ordem: capa, pódio, troféus, horários, perfis e encerramento. */
export function buildStoryCards(report: Report): StoryCard[] {
  return [cover(report), podium(report), trophies(report), hours(report), profiles(report), closing(report)];
}
