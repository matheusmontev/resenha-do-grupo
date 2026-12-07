import type { ChatStats, Count, PersonStats, Report } from './types.ts';

/**
 * Verificações de coerência interna de `ChatStats` e `Report`.
 *
 * Devolvem a lista de problemas encontrados (vazia = tudo certo), em pt-BR.
 * Usadas nos testes dos mocks e pensadas para os testes do motor de estatísticas (Tarefa 3)
 * e de troféus/perfis (Tarefa 5): `expect(checkChatStats(computeStats(chat))).toEqual([])`.
 */

const DAY_MS = 86_400_000;

const sum = (values: readonly number[]): number => values.reduce((acc, v) => acc + v, 0);

/** Soma de todas as mídias de uma pessoa. */
export function mediaTotal(person: PersonStats): number {
  return sum(Object.values(person.media));
}

/** Dia (meia-noite UTC de parede) de um timestamp. */
const dayStart = (ts: number): number => Math.floor(ts / DAY_MS) * DAY_MS;

/** 'AAAA-MM-DD' → timestamp da meia-noite UTC, ou `NaN` se inválida. */
export function parseIsoDay(date: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return Number.NaN;
  const [, y, m, d] = match;
  const ts = Date.UTC(Number(y), Number(m) - 1, Number(d));
  const back = new Date(ts);
  return back.getUTCDate() === Number(d) && back.getUTCMonth() === Number(m) - 1 ? ts : Number.NaN;
}

/** Timestamp → 'AAAA-MM'. */
export function monthKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function isSortedDesc(counts: readonly Count[]): boolean {
  return counts.every((c, i) => i === 0 || counts[i - 1]!.count >= c.count);
}

/** Verifica a coerência interna de um `ChatStats`. */
export function checkChatStats(stats: ChatStats): string[] {
  const errors: string[] = [];
  const fail = (msg: string) => errors.push(msg);
  const { people, totals, range } = stats;
  const names = new Set(people.map((p) => p.name));

  if (stats.schemaVersion !== 1) fail(`schemaVersion inesperado: ${String(stats.schemaVersion)}`);
  if (names.size !== people.length) fail('nomes repetidos em people');
  if (totals.participants !== people.length) fail('totals.participants ≠ people.length');
  if (!stats.isGroup && people.length !== 2) fail('conversa a dois deve ter exatamente 2 pessoas');
  if (!stats.isGroup && !stats.pair) fail('conversa a dois sem pair');
  if (stats.isGroup && stats.pair) fail('grupo não deve ter pair');

  // Período
  if (range.end < range.start) fail('range.end < range.start');
  const expectedDays = (dayStart(range.end) - dayStart(range.start)) / DAY_MS + 1;
  if (range.days !== expectedDays) fail(`range.days = ${range.days}, esperado ${expectedDays}`);
  if (totals.activeDays > range.days) fail('totals.activeDays > range.days');

  // Pessoas ordenadas e somas
  people.forEach((p, i) => {
    const prev = people[i - 1];
    if (prev && prev.messages < p.messages) fail(`people fora de ordem em ${p.name}`);
  });
  const totalOf = (pick: (p: PersonStats) => number) => sum(people.map(pick));
  const checks: [keyof ChatStats['totals'], number][] = [
    ['messages', totalOf((p) => p.messages)],
    ['words', totalOf((p) => p.words)],
    ['media', totalOf(mediaTotal)],
    ['audios', totalOf((p) => p.media.audio)],
    ['stickers', totalOf((p) => p.media.sticker)],
    ['deleted', totalOf((p) => p.deleted)],
    ['edited', totalOf((p) => p.edited)],
    ['laughs', totalOf((p) => p.laughs)],
    ['emojis', totalOf((p) => p.emojis)],
  ];
  for (const [key, expected] of checks) {
    if (totals[key] !== expected) fail(`totals.${key} = ${totals[key]}, soma das pessoas = ${expected}`);
  }

  // Por pessoa
  for (const p of people) {
    const tag = `[${p.name}]`;
    if (p.byHour.length !== 24) fail(`${tag} byHour deve ter 24 posições`);
    if (p.byWeekday.length !== 7) fail(`${tag} byWeekday deve ter 7 posições`);
    if (sum(p.byHour) !== p.messages) fail(`${tag} soma de byHour ≠ messages`);
    if (sum(p.byWeekday) !== p.messages) fail(`${tag} soma de byWeekday ≠ messages`);
    if (sum(p.byHour.slice(0, 5)) !== p.nightMessages) fail(`${tag} nightMessages ≠ byHour[0..4]`);
    if (sum(p.byHour.slice(5, 9)) !== p.earlyMessages) fail(`${tag} earlyMessages ≠ byHour[5..8]`);
    const textMessages = p.messages - mediaTotal(p) - p.deleted;
    if (textMessages < 0) fail(`${tag} mídias + apagadas > messages`);
    for (const [field, value] of [
      ['laughs', p.laughs],
      ['questions', p.questions],
      ['edited', p.edited],
    ] as const) {
      if (value > textMessages) fail(`${tag} ${field} > mensagens de texto`);
    }
    const expectedRate = p.messages ? p.laughs / p.messages : 0;
    if (Math.abs(p.laughRate - expectedRate) > 1e-9) fail(`${tag} laughRate ≠ laughs/messages`);
    const expectedAvg = textMessages ? p.words / textMessages : 0;
    if (Math.abs(p.avgWordsPerMessage - expectedAvg) > 0.01) fail(`${tag} avgWordsPerMessage incoerente`);
    if (p.topEmojis.length > 5 || p.topWords.length > 5) fail(`${tag} top 5 com mais de 5 itens`);
    if (!isSortedDesc(p.topEmojis) || !isSortedDesc(p.topWords)) fail(`${tag} tops fora de ordem`);
    if (sum(p.topEmojis.map((c) => c.count)) > p.emojis) fail(`${tag} topEmojis somam mais que emojis`);
    if (sum(p.topWords.map((c) => c.count)) > p.words) fail(`${tag} topWords somam mais que words`);
    if (p.firstMessageAt < range.start || p.lastMessageAt > range.end || p.firstMessageAt > p.lastMessageAt) {
      fail(`${tag} first/lastMessageAt fora do período`);
    }
    const span = (dayStart(p.lastMessageAt) - dayStart(p.firstMessageAt)) / DAY_MS + 1;
    if (p.activeDays > span || p.activeDays > totals.activeDays) fail(`${tag} activeDays impossível`);
    if (p.longestStreakDays > p.activeDays) fail(`${tag} longestStreakDays > activeDays`);
    if (p.longestStreakDays > stats.longestStreak.days) fail(`${tag} sequência maior que a da conversa`);
    if (p.longestMonologue > p.messages) fail(`${tag} longestMonologue > messages`);
    if (p.medianReplyMinutes !== null && p.medianReplyMinutes < 0) fail(`${tag} medianReplyMinutes < 0`);
  }
  if (people.length && Math.min(...people.map((p) => p.firstMessageAt)) !== range.start) {
    fail('range.start ≠ primeira mensagem');
  }
  if (people.length && Math.max(...people.map((p) => p.lastMessageAt)) !== range.end) {
    fail('range.end ≠ última mensagem');
  }

  // Distribuições da conversa
  if (stats.byWeekday.length !== 7) fail('byWeekday deve ter 7 posições');
  if (sum(stats.byWeekday) !== totals.messages) fail('soma de byWeekday ≠ totals.messages');
  stats.byWeekday.forEach((v, d) => {
    if (v !== totalOf((p) => p.byWeekday[d] ?? 0)) fail(`byWeekday[${d}] ≠ soma das pessoas`);
  });
  if (stats.heatmap.length !== 7 || stats.heatmap.some((row) => row.length !== 24)) {
    fail('heatmap deve ser 7×24');
  } else {
    stats.heatmap.forEach((row, d) => {
      if (sum(row) !== stats.byWeekday[d]) fail(`linha ${d} do heatmap ≠ byWeekday[${d}]`);
    });
    for (let h = 0; h < 24; h++) {
      const column = sum(stats.heatmap.map((row) => row[h] ?? 0));
      if (column !== totalOf((p) => p.byHour[h] ?? 0)) fail(`coluna ${h}h do heatmap ≠ soma de byHour`);
    }
  }

  // Meses: contíguos, cronológicos, do mês inicial ao final
  if (sum(stats.byMonth.map((m) => m.count)) !== totals.messages) fail('soma de byMonth ≠ totals.messages');
  const months: string[] = [];
  const startDate = new Date(range.start);
  // Date.UTC normaliza meses > 11 para o ano seguinte.
  for (let i = 0; ; i++) {
    const first = Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + i, 1);
    if (first > range.end) break;
    months.push(monthKey(first));
  }
  if (stats.byMonth.map((m) => m.key).join() !== months.join()) {
    fail(`byMonth deve cobrir ${months[0]}..${months.at(-1)} sem buracos`);
  }

  // Tops da conversa
  if (stats.topWords.length > 30) fail('topWords com mais de 30 itens');
  if (stats.topEmojis.length > 20) fail('topEmojis com mais de 20 itens');
  if (!isSortedDesc(stats.topWords) || !isSortedDesc(stats.topEmojis)) fail('tops da conversa fora de ordem');
  if (sum(stats.topEmojis.map((c) => c.count)) > totals.emojis)
    fail('topEmojis somam mais que totals.emojis');
  for (const [list, pick] of [
    [stats.topWords, (p: PersonStats) => p.topWords],
    [stats.topEmojis, (p: PersonStats) => p.topEmojis],
  ] as const) {
    for (const item of list) {
      const fromPeople = totalOf((p) => pick(p).find((c) => c.key === item.key)?.count ?? 0);
      if (fromPeople > item.count) fail(`"${item.key}": pessoas somam mais que o total da conversa`);
    }
  }

  // Dias e silêncio
  const busiest = parseIsoDay(stats.busiestDay.date);
  if (Number.isNaN(busiest) || busiest < dayStart(range.start) || busiest > range.end) {
    fail('busiestDay fora do período');
  } else {
    const monthCount = stats.byMonth.find((m) => m.key === monthKey(busiest))?.count ?? 0;
    if (stats.busiestDay.count > monthCount) fail('busiestDay.count > mensagens do mês');
  }
  const streakStart = parseIsoDay(stats.longestStreak.start);
  const streakEnd = parseIsoDay(stats.longestStreak.end);
  if (Number.isNaN(streakStart) || Number.isNaN(streakEnd)) {
    fail('longestStreak com data inválida');
  } else {
    if ((streakEnd - streakStart) / DAY_MS + 1 !== stats.longestStreak.days) {
      fail('longestStreak.days não bate com start/end');
    }
    if (streakStart < dayStart(range.start) || streakEnd > range.end) fail('longestStreak fora do período');
  }
  if (stats.longestStreak.days > totals.activeDays) fail('longestStreak.days > totals.activeDays');
  const silence = stats.longestSilence;
  if (silence.start < range.start || silence.end > range.end || silence.end <= silence.start) {
    fail('longestSilence fora do período');
  }
  if (Math.abs((silence.end - silence.start) / 3_600_000 - silence.hours) > 1e-6) {
    fail('longestSilence.hours ≠ end - start');
  }

  // Quem responde quem
  if (stats.replyPairs.length > 20) fail('replyPairs com mais de 20 pares');
  stats.replyPairs.forEach((pair, i) => {
    if (!names.has(pair.from) || !names.has(pair.to) || pair.from === pair.to) {
      fail(`replyPairs[${i}] com nomes inválidos`);
    }
    const prev = stats.replyPairs[i - 1];
    if (prev && prev.count < pair.count) fail('replyPairs fora de ordem');
  });
  for (const p of people) {
    const replies = sum(stats.replyPairs.filter((r) => r.from === p.name).map((r) => r.count));
    if (replies > p.messages) fail(`[${p.name}] responde mais vezes do que mandou mensagens`);
  }

  // Conversa a dois
  if (stats.pair) {
    const pair = stats.pair;
    const lists = {
      starts: pair.starts,
      goodMorning: pair.goodMorning,
      goodNight: pair.goodNight,
      loveWords: pair.loveWords,
      medianReplyMinutes: pair.medianReplyMinutes,
    };
    for (const [field, list] of Object.entries(lists)) {
      if (list.some((c) => !names.has(c.key))) fail(`pair.${field} com nome desconhecido`);
    }
    for (const p of people) {
      const starts = pair.starts.find((c) => c.key === p.name)?.count;
      if (starts !== undefined && starts !== p.conversationStarts) fail(`pair.starts ≠ conversationStarts`);
      const reply = pair.medianReplyMinutes.find((c) => c.key === p.name)?.count;
      if (reply !== undefined && reply !== p.medianReplyMinutes) fail('pair.medianReplyMinutes incoerente');
    }
    if (pair.longestCallOrSilenceHours !== silence.hours) fail('pair.longestCallOrSilenceHours ≠ silêncio');
  }

  return errors;
}

/** Verifica `ChatStats` + coerência de troféus e perfis com as pessoas. */
export function checkReport(report: Report): string[] {
  const errors = checkChatStats(report.stats);
  const fail = (msg: string) => errors.push(msg);
  const names = report.stats.people.map((p) => p.name);
  const nameSet = new Set(names);
  const trophyIds = new Set<string>();

  for (const t of report.trophies) {
    if (trophyIds.has(t.id)) fail(`troféu repetido: ${t.id}`);
    trophyIds.add(t.id);
    if (!nameSet.has(t.winner)) fail(`troféu ${t.id}: vencedor desconhecido`);
    if (t.coWinners.some((n) => !nameSet.has(n) || n === t.winner))
      fail(`troféu ${t.id}: coWinners inválidos`);
    if (!t.title.trim() || !t.phrase.trim() || !t.valueLabel.trim() || !t.emoji) {
      fail(`troféu ${t.id}: texto vazio`);
    }
  }

  if (report.profiles.map((p) => p.name).join('\u0000') !== names.join('\u0000')) {
    fail('profiles deve ter um perfil por pessoa, na ordem de stats.people');
  }
  for (const profile of report.profiles) {
    for (const id of profile.trophyIds) {
      const trophy = report.trophies.find((t) => t.id === id);
      if (!trophy) fail(`[${profile.name}] trophyId desconhecido: ${id}`);
      else if (trophy.winner !== profile.name && !trophy.coWinners.includes(profile.name)) {
        fail(`[${profile.name}] listado em ${id} sem ter ganhado`);
      }
    }
  }
  for (const t of report.trophies) {
    for (const name of [t.winner, ...t.coWinners]) {
      const profile = report.profiles.find((p) => p.name === name);
      if (profile && !profile.trophyIds.includes(t.id)) fail(`[${name}] perfil sem o troféu ${t.id}`);
    }
  }
  return errors;
}
