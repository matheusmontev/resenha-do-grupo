import type { ChatStats, Count, PersonStats, Report } from './types.ts';

/**
 * Verificações de coerência interna de `ChatStats` e `Report`.
 *
 * Devolvem a lista de problemas encontrados (vazia = tudo certo), em pt-BR. Cada mensagem diz o campo,
 * a pessoa ou o índice (quando há) e os valores esperado e obtido.
 * Usadas nos testes dos mocks e pensadas para os testes do motor de estatísticas (Tarefa 3),
 * de troféus/perfis (Tarefa 5) e do decoder do link (Tarefa 8):
 * `expect(checkChatStats(computeStats(chat))).toEqual([])`.
 *
 * Nunca lançam erro nem travam, mesmo com `NaN`/`Infinity`: um dado inválido vira mensagem na lista.
 */

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** Respostas têm pausa < 6 h (D3); logo toda mediana de resposta fica abaixo disto. */
const MAX_REPLY_MINUTES = 6 * 60;
/** Folga para a mediana arredondada (ex.: 1 casa decimal) ao compará-la com o maior silêncio. */
const MEDIAN_TOLERANCE_MIN = 0.1;
/** Limite de meses em `byMonth` (100 anos), para o laço nunca ficar gigante com dados absurdos. */
const MAX_MONTHS = 1200;
/** Maior timestamp que `Date` aceita (±8,64e15 ms). */
const MAX_DATE_MS = 8.64e15;

const sum = (values: readonly number[]): number => values.reduce((acc, v) => acc + v, 0);

/** Valor legível em mensagens de erro (`NaN`, `Infinity`, `-0`, strings com aspas). */
const show = (value: unknown): string => (typeof value === 'string' ? JSON.stringify(value) : String(value));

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

/** `true` se a lista está em ordem decrescente de `count`. */
function isSortedDesc(counts: readonly Count[]): boolean {
  return counts.every((c, i) => i === 0 || counts[i - 1]!.count >= c.count);
}

/** Chaves que aparecem mais de uma vez. */
function duplicates(keys: readonly string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
  }
  return [...repeated];
}

/** Verifica a coerência interna de um `ChatStats`. */
export function checkChatStats(stats: ChatStats): string[] {
  const errors: string[] = [];
  const fail = (msg: string) => errors.push(msg);
  /** Contagem: inteiro finito ≥ `min` (0 por padrão). Devolve `true` se válida. */
  const count = (field: string, value: number, min = 0): boolean => {
    if (Number.isInteger(value) && value >= min) return true;
    fail(`${field}: esperado inteiro ≥ ${min}, obtido ${show(value)}`);
    return false;
  };
  /** Valor real finito. Devolve `true` se válido. */
  const real = (field: string, value: number): boolean => {
    if (Number.isFinite(value)) return true;
    fail(`${field}: esperado número finito, obtido ${show(value)}`);
    return false;
  };
  const { people, totals, range } = stats;
  const names = new Set(people.map((p) => p.name));

  if (stats.schemaVersion !== 1) fail(`schemaVersion inesperado: ${show(stats.schemaVersion)}`);

  // Período: validado antes de qualquer laço (NaN/Infinity fariam o laço de byMonth não terminar).
  const rangeOk = [range.start, range.end].every((ts) => Number.isFinite(ts) && Math.abs(ts) <= MAX_DATE_MS);
  if (!rangeOk) {
    fail(
      `range.start/range.end: esperado timestamp finito, obtido start=${show(range.start)}, end=${show(range.end)}`,
    );
    return errors;
  }
  if (range.end < range.start) {
    fail(`range.end < range.start: start=${range.start}, end=${range.end}`);
    return errors;
  }
  const expectedDays = (dayStart(range.end) - dayStart(range.start)) / DAY_MS + 1;
  if (range.days !== expectedDays) fail(`range.days = ${show(range.days)}, esperado ${expectedDays}`);

  // Pessoas (D2): ≥ 2, cada uma com ≥ 1 mensagem; dupla = exatamente 2; mais de 2 ⇒ grupo.
  if (people.length < 2) fail(`people: esperado ≥ 2 pessoas com mensagem (D2), obtido ${people.length}`);
  const repeatedNames = duplicates(people.map((p) => p.name));
  if (repeatedNames.length) fail(`nomes repetidos em people: ${repeatedNames.map(show).join(', ')}`);
  people.forEach((p, i) => {
    if (!p.name.trim()) fail(`people[${i}].name vazio`);
  });
  if (totals.participants !== people.length) {
    fail(
      `totals.participants ≠ people.length: esperado ${people.length}, obtido ${show(totals.participants)}`,
    );
  }
  if (!stats.isGroup && people.length !== 2) {
    fail(`conversa a dois deve ter exatamente 2 pessoas: obtido ${people.length}`);
  }
  if (!stats.isGroup && people.length > 2)
    fail(`conversa com ${people.length} pessoas deve ter isGroup = true`);
  if (!stats.isGroup && !stats.pair) fail('conversa a dois sem pair');
  if (stats.isGroup && stats.pair) fail('grupo não deve ter pair');

  // Ordem: messages desc; empate → nome (localeCompare pt-BR).
  people.forEach((p, i) => {
    const prev = people[i - 1];
    if (!prev) return;
    const tieOutOfOrder = prev.messages === p.messages && prev.name.localeCompare(p.name, 'pt-BR') > 0;
    if (prev.messages < p.messages || tieOutOfOrder) {
      fail(
        `people fora de ordem em people[${i}] (${show(p.name)}, ${p.messages} msgs) depois de ` +
          `${show(prev.name)} (${prev.messages} msgs): esperado messages desc, empate por nome`,
      );
    }
  });

  // Totais
  const totalKeys = [
    'messages',
    'words',
    'media',
    'audios',
    'stickers',
    'deleted',
    'edited',
    'laughs',
    'emojis',
    'participants',
  ] as const;
  for (const key of totalKeys) count(`totals.${key}`, totals[key]);
  count('totals.activeDays', totals.activeDays, 1);
  if (totals.activeDays > range.days) {
    fail(`totals.activeDays > range.days: activeDays=${totals.activeDays}, range.days=${range.days}`);
  }
  if (totals.activeDays > totals.messages) {
    fail(`totals.activeDays > totals.messages: ${totals.activeDays} > ${totals.messages}`);
  }
  const totalOf = (pick: (p: PersonStats) => number) => sum(people.map(pick));
  const sums: [keyof ChatStats['totals'], number][] = [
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
  for (const [key, expected] of sums) {
    if (totals[key] !== expected)
      fail(`totals.${key} = ${show(totals[key])}, soma das pessoas = ${expected}`);
  }

  // Respostas por pessoa (D3), a partir de replyPairs (top 20: pode estar truncada em grupos grandes).
  const repliesFrom = (name: string) =>
    sum(stats.replyPairs.filter((r) => r.from === name).map((r) => r.count));
  const repliesTo = (name: string) => sum(stats.replyPairs.filter((r) => r.to === name).map((r) => r.count));
  /** Com até 5 pessoas há no máximo 20 pares possíveis, então replyPairs está completa. */
  const replyPairsComplete = people.length * (people.length - 1) <= 20;

  // Por pessoa
  for (const p of people) {
    const tag = `[${p.name}]`;
    count(`${tag} messages`, p.messages, 1);
    const personCounts = [
      ['words', p.words],
      ['chars', p.chars],
      ['deleted', p.deleted],
      ['edited', p.edited],
      ['questions', p.questions],
      ['laughs', p.laughs],
      ['emojis', p.emojis],
      ['conversationStarts', p.conversationStarts],
      ['longestMessageWords', p.longestMessageWords],
      ['nightMessages', p.nightMessages],
      ['earlyMessages', p.earlyMessages],
    ] as const;
    for (const [field, value] of personCounts) count(`${tag} ${field}`, value);
    for (const [kind, value] of Object.entries(p.media)) count(`${tag} media.${kind}`, value);
    count(`${tag} activeDays`, p.activeDays, 1);
    count(`${tag} longestStreakDays`, p.longestStreakDays, 1);
    count(`${tag} longestMonologue`, p.longestMonologue, 1);
    real(`${tag} firstMessageAt`, p.firstMessageAt);
    real(`${tag} lastMessageAt`, p.lastMessageAt);

    if (p.byHour.length !== 24) fail(`${tag} byHour deve ter 24 posições: obtido ${p.byHour.length}`);
    if (p.byWeekday.length !== 7) fail(`${tag} byWeekday deve ter 7 posições: obtido ${p.byWeekday.length}`);
    p.byHour.forEach((v, h) => count(`${tag} byHour[${h}]`, v));
    p.byWeekday.forEach((v, d) => count(`${tag} byWeekday[${d}]`, v));
    if (sum(p.byHour) !== p.messages) {
      fail(`${tag} soma de byHour ≠ messages: esperado ${p.messages}, obtido ${sum(p.byHour)}`);
    }
    if (sum(p.byWeekday) !== p.messages) {
      fail(`${tag} soma de byWeekday ≠ messages: esperado ${p.messages}, obtido ${sum(p.byWeekday)}`);
    }
    const night = sum(p.byHour.slice(0, 5));
    if (night !== p.nightMessages) {
      fail(`${tag} nightMessages ≠ byHour[0..4]: esperado ${night}, obtido ${show(p.nightMessages)}`);
    }
    const early = sum(p.byHour.slice(5, 9));
    if (early !== p.earlyMessages) {
      fail(`${tag} earlyMessages ≠ byHour[5..8]: esperado ${early}, obtido ${show(p.earlyMessages)}`);
    }

    const textMessages = p.messages - mediaTotal(p) - p.deleted;
    if (textMessages < 0) {
      fail(`${tag} mídias + apagadas > messages: ${mediaTotal(p)} + ${p.deleted} > ${p.messages}`);
    }
    for (const [field, value] of [
      ['laughs', p.laughs],
      ['questions', p.questions],
      ['edited', p.edited],
    ] as const) {
      if (value > textMessages) fail(`${tag} ${field} > mensagens de texto: ${value} > ${textMessages}`);
    }
    if (p.words > p.chars) fail(`${tag} words > chars: ${p.words} > ${p.chars}`);
    if (p.longestMessageWords > p.words) {
      fail(`${tag} longestMessageWords > words: ${p.longestMessageWords} > ${p.words}`);
    }

    if (real(`${tag} laughRate`, p.laughRate)) {
      if (p.laughRate < 0 || p.laughRate > 1) fail(`${tag} laughRate fora de [0, 1]: obtido ${p.laughRate}`);
      const expectedRate = p.messages ? p.laughs / p.messages : 0;
      if (Math.abs(p.laughRate - expectedRate) > 1e-9) {
        fail(`${tag} laughRate ≠ laughs/messages: esperado ${expectedRate}, obtido ${p.laughRate}`);
      }
    }
    if (real(`${tag} avgWordsPerMessage`, p.avgWordsPerMessage)) {
      if (p.avgWordsPerMessage < 0) fail(`${tag} avgWordsPerMessage < 0: obtido ${p.avgWordsPerMessage}`);
      const expectedAvg = textMessages > 0 ? p.words / textMessages : 0;
      if (Math.abs(p.avgWordsPerMessage - expectedAvg) > 0.01) {
        fail(`${tag} avgWordsPerMessage incoerente: esperado ${expectedAvg}, obtido ${p.avgWordsPerMessage}`);
      }
    }

    // Tops pessoais
    for (const [field, list, total] of [
      ['topEmojis', p.topEmojis, p.emojis],
      ['topWords', p.topWords, p.words],
    ] as const) {
      if (list.length > 5) fail(`${tag} ${field}: top 5 com mais de 5 itens (obtido ${list.length})`);
      list.forEach((c, j) => count(`${tag} ${field}[${j}].count`, c.count, 1));
      if (!isSortedDesc(list)) fail(`${tag} ${field}: tops fora de ordem (esperado count desc)`);
      const repeated = duplicates(list.map((c) => c.key));
      if (repeated.length) fail(`${tag} ${field} com chave repetida: ${repeated.map(show).join(', ')}`);
      const listSum = sum(list.map((c) => c.count));
      if (listSum > total)
        fail(
          `${tag} ${field} somam mais que ${field === 'topWords' ? 'words' : 'emojis'}: ${listSum} > ${total}`,
        );
    }

    // Período da pessoa
    if (p.firstMessageAt < range.start || p.lastMessageAt > range.end || p.firstMessageAt > p.lastMessageAt) {
      fail(
        `${tag} first/lastMessageAt fora do período: first=${show(p.firstMessageAt)}, ` +
          `last=${show(p.lastMessageAt)}, range=${range.start}..${range.end}`,
      );
    }
    const span = (dayStart(p.lastMessageAt) - dayStart(p.firstMessageAt)) / DAY_MS + 1;
    if (p.activeDays > span || p.activeDays > totals.activeDays || p.activeDays > p.messages) {
      fail(
        `${tag} activeDays impossível: ${p.activeDays} (máximo ${Math.min(span, totals.activeDays, p.messages)})`,
      );
    }
    if (p.longestStreakDays > p.activeDays) {
      fail(`${tag} longestStreakDays > activeDays: ${p.longestStreakDays} > ${p.activeDays}`);
    }
    if (p.longestStreakDays > stats.longestStreak.days) {
      fail(
        `${tag} sequência maior que a da conversa: longestStreakDays=${p.longestStreakDays}, ` +
          `longestStreak.days=${stats.longestStreak.days}`,
      );
    }
    if (p.longestMonologue > p.messages) {
      fail(`${tag} longestMonologue > messages: ${p.longestMonologue} > ${p.messages}`);
    }

    // Respostas (D3)
    const median = p.medianReplyMinutes;
    if (median !== null && real(`${tag} medianReplyMinutes`, median)) {
      if (median < 0) fail(`${tag} medianReplyMinutes < 0: obtido ${median}`);
      if (median >= MAX_REPLY_MINUTES) {
        fail(
          `${tag} medianReplyMinutes ≥ ${MAX_REPLY_MINUTES} (respostas têm pausa < 6 h): obtido ${median}`,
        );
      }
    }
    const from = repliesFrom(p.name);
    if (from + p.conversationStarts > p.messages) {
      fail(
        `${tag} responde mais vezes do que mandou: respostas em replyPairs (${from}) + ` +
          `conversationStarts (${p.conversationStarts}) > messages (${p.messages})`,
      );
    }
    const to = repliesTo(p.name);
    if (to > p.messages) fail(`${tag} recebe mais respostas do que mandou mensagens: ${to} > ${p.messages}`);
    if (from > 0 && median === null) {
      fail(`${tag} medianReplyMinutes = null, mas tem ${from} respostas em replyPairs (mesmo conjunto, D3)`);
    }
    if (replyPairsComplete && from === 0 && median !== null) {
      fail(`${tag} medianReplyMinutes = ${show(median)}, mas não tem nenhuma resposta em replyPairs (D3)`);
    }
    // A 1ª mensagem de cada pessoa nunca continua uma mensagem dela mesma: é início de conversa ou resposta.
    if (replyPairsComplete && p.messages >= 1 && p.conversationStarts + from < 1) {
      fail(
        `${tag} sem início de conversa nem resposta: a 1ª mensagem da pessoa tem de ser uma das duas (D3); ` +
          `conversationStarts=${p.conversationStarts}, respostas em replyPairs=${from}`,
      );
    }
  }
  // A 1ª mensagem da conversa sempre conta como início (D3).
  if (people.length && totals.messages >= 1 && totalOf((p) => p.conversationStarts) < 1) {
    fail('soma de conversationStarts = 0: a 1ª mensagem da conversa sempre é início de conversa (D3)');
  }
  if (people.length) {
    const first = Math.min(...people.map((p) => p.firstMessageAt));
    if (first !== range.start)
      fail(`range.start ≠ primeira mensagem: esperado ${first}, obtido ${range.start}`);
    const last = Math.max(...people.map((p) => p.lastMessageAt));
    if (last !== range.end) fail(`range.end ≠ última mensagem: esperado ${last}, obtido ${range.end}`);
  }

  // Distribuições da conversa
  if (stats.byWeekday.length !== 7) fail(`byWeekday deve ter 7 posições: obtido ${stats.byWeekday.length}`);
  stats.byWeekday.forEach((v, d) => count(`byWeekday[${d}]`, v));
  if (sum(stats.byWeekday) !== totals.messages) {
    fail(`soma de byWeekday ≠ totals.messages: esperado ${totals.messages}, obtido ${sum(stats.byWeekday)}`);
  }
  stats.byWeekday.forEach((v, d) => {
    const expected = totalOf((p) => p.byWeekday[d] ?? 0);
    if (v !== expected) fail(`byWeekday[${d}] ≠ soma das pessoas: esperado ${expected}, obtido ${v}`);
  });
  if (stats.heatmap.length !== 7 || stats.heatmap.some((row) => row.length !== 24)) {
    fail(
      `heatmap deve ser 7×24: obtido ${stats.heatmap.length} linhas (${stats.heatmap.map((r) => r.length).join(', ')})`,
    );
  } else {
    stats.heatmap.forEach((row, d) => row.forEach((v, h) => count(`heatmap[${d}][${h}]`, v)));
    stats.heatmap.forEach((row, d) => {
      if (sum(row) !== stats.byWeekday[d]) {
        fail(
          `linha ${d} do heatmap ≠ byWeekday[${d}]: esperado ${show(stats.byWeekday[d])}, obtido ${sum(row)}`,
        );
      }
    });
    for (let h = 0; h < 24; h++) {
      const column = sum(stats.heatmap.map((row) => row[h] ?? 0));
      const expected = totalOf((p) => p.byHour[h] ?? 0);
      if (column !== expected) {
        fail(`coluna ${h}h do heatmap ≠ soma de byHour: esperado ${expected}, obtido ${column}`);
      }
    }
  }

  // Meses: contíguos, cronológicos, do mês inicial ao final. A quantidade é calculada antes do laço.
  stats.byMonth.forEach((m, i) => count(`byMonth[${i}] (${show(m.key)}).count`, m.count));
  const byMonthSum = sum(stats.byMonth.map((m) => m.count));
  if (byMonthSum !== totals.messages) {
    fail(`soma de byMonth ≠ totals.messages: esperado ${totals.messages}, obtido ${byMonthSum}`);
  }
  const startDate = new Date(range.start);
  const endDate = new Date(range.end);
  const monthCount =
    (endDate.getUTCFullYear() - startDate.getUTCFullYear()) * 12 +
    (endDate.getUTCMonth() - startDate.getUTCMonth()) +
    1;
  if (monthCount > MAX_MONTHS) {
    fail(`range cobre ${monthCount} meses: esperado no máximo ${MAX_MONTHS}`);
  } else {
    const months: string[] = [];
    for (let i = 0; i < monthCount; i++) {
      // Date.UTC normaliza meses > 11 para o ano seguinte.
      months.push(monthKey(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + i, 1)));
    }
    const got = stats.byMonth.map((m) => m.key);
    if (got.length !== months.length || got.some((key, i) => key !== months[i])) {
      fail(
        `byMonth deve cobrir ${months[0]}..${months.at(-1)} sem buracos: ` +
          `esperado ${months.length} meses, obtido [${got.join(', ')}]`,
      );
    }
  }

  // Tops da conversa
  if (stats.topWords.length > 30) fail(`topWords com mais de 30 itens: obtido ${stats.topWords.length}`);
  if (stats.topEmojis.length > 20) fail(`topEmojis com mais de 20 itens: obtido ${stats.topEmojis.length}`);
  for (const [field, list, total, pick] of [
    ['topWords', stats.topWords, totals.words, (p: PersonStats) => p.topWords],
    ['topEmojis', stats.topEmojis, totals.emojis, (p: PersonStats) => p.topEmojis],
  ] as const) {
    list.forEach((c, i) => count(`${field}[${i}].count`, c.count, 1));
    if (!isSortedDesc(list)) fail(`tops da conversa fora de ordem: ${field} (esperado count desc)`);
    const repeated = duplicates(list.map((c) => c.key));
    if (repeated.length) fail(`${field} com chave repetida: ${repeated.map(show).join(', ')}`);
    const listSum = sum(list.map((c) => c.count));
    if (listSum > total)
      fail(
        `${field} somam mais que totals.${field === 'topWords' ? 'words' : 'emojis'}: ${listSum} > ${total}`,
      );
    for (const item of list) {
      const fromPeople = totalOf((p) => pick(p).find((c) => c.key === item.key)?.count ?? 0);
      if (fromPeople > item.count) {
        fail(
          `${field} ${show(item.key)}: pessoas somam mais que o total da conversa: ${fromPeople} > ${item.count}`,
        );
      }
    }
  }

  // Dia mais cheio
  const busiest = parseIsoDay(stats.busiestDay.date);
  count('busiestDay.count', stats.busiestDay.count, 1);
  if (Number.isNaN(busiest) || busiest < dayStart(range.start) || busiest > range.end) {
    fail(
      `busiestDay.date fora do período: obtido ${show(stats.busiestDay.date)}, esperado entre ` +
        `${new Date(dayStart(range.start)).toISOString().slice(0, 10)} e ${new Date(range.end).toISOString().slice(0, 10)}`,
    );
  } else {
    const monthTotal = stats.byMonth.find((m) => m.key === monthKey(busiest))?.count ?? 0;
    if (stats.busiestDay.count > monthTotal) {
      fail(`busiestDay.count > mensagens do mês: ${stats.busiestDay.count} > ${monthTotal}`);
    }
  }
  if (stats.busiestDay.count > totals.messages) {
    fail(`busiestDay.count > totals.messages: ${stats.busiestDay.count} > ${totals.messages}`);
  }
  if (totals.activeDays > 0) {
    // O dia mais cheio tem pelo menos a média por dia ativo.
    const minBusiest = Math.ceil(totals.messages / totals.activeDays);
    if (stats.busiestDay.count < minBusiest) {
      fail(
        `busiestDay.count abaixo da média por dia ativo: esperado ≥ ${minBusiest}, obtido ${stats.busiestDay.count}`,
      );
    }
  }

  // Maior sequência
  const streak = stats.longestStreak;
  const streakStart = parseIsoDay(streak.start);
  const streakEnd = parseIsoDay(streak.end);
  count('longestStreak.days', streak.days, 1);
  if (Number.isNaN(streakStart) || Number.isNaN(streakEnd)) {
    fail(`longestStreak com data inválida: start=${show(streak.start)}, end=${show(streak.end)}`);
  } else {
    if (streakEnd < streakStart)
      fail(`longestStreak.end < longestStreak.start: ${streak.end} < ${streak.start}`);
    const expected = (streakEnd - streakStart) / DAY_MS + 1;
    if (expected !== streak.days) {
      fail(`longestStreak.days não bate com start/end: esperado ${expected}, obtido ${show(streak.days)}`);
    }
    if (streakStart < dayStart(range.start) || streakEnd > range.end) {
      fail(`longestStreak fora do período: ${streak.start}..${streak.end}`);
    }
  }
  if (streak.days > totals.activeDays) {
    fail(`longestStreak.days > totals.activeDays: ${streak.days} > ${totals.activeDays}`);
  }
  if (totals.activeDays === range.days && streak.days !== range.days) {
    fail(`longestStreak.days: todos os ${range.days} dias têm mensagem, obtido ${show(streak.days)}`);
  }

  // Maior silêncio (D4: 0 h é válido)
  const silence = stats.longestSilence;
  const silenceOk = [
    real('longestSilence.start', silence.start),
    real('longestSilence.end', silence.end),
    real('longestSilence.hours', silence.hours),
  ].every(Boolean);
  if (silenceOk) {
    if (silence.hours < 0) fail(`longestSilence.hours < 0: obtido ${silence.hours}`);
    // Toda resposta é um intervalo entre mensagens consecutivas, logo nenhuma mediana passa do maior silêncio.
    for (const p of people) {
      const median = p.medianReplyMinutes;
      if (median !== null && Number.isFinite(median) && median > silence.hours * 60 + MEDIAN_TOLERANCE_MIN) {
        fail(
          `[${p.name}] medianReplyMinutes maior que o maior silêncio: ${median} min > ` +
            `${silence.hours * 60} min (longestSilence.hours × 60)`,
        );
      }
    }
    if (silence.start < range.start || silence.end > range.end || silence.end < silence.start) {
      fail(
        `longestSilence fora do período: start=${silence.start}, end=${silence.end}, ` +
          `range=${range.start}..${range.end}`,
      );
    }
    const hours = (silence.end - silence.start) / HOUR_MS;
    if (Math.abs(hours - silence.hours) > 1e-6) {
      fail(`longestSilence.hours ≠ end - start: esperado ${hours}, obtido ${silence.hours}`);
    }
    if (totals.activeDays < range.days && silence.hours < 24) {
      fail(
        `longestSilence.hours: há ${range.days - totals.activeDays} dia(s) sem mensagem no período, ` +
          `esperado ≥ 24, obtido ${silence.hours}`,
      );
    }
    if (
      totals.messages < 2 &&
      (silence.start !== range.start || silence.end !== range.start || silence.hours !== 0)
    ) {
      fail(
        `longestSilence com menos de 2 mensagens: esperado { start: range.start, end: range.start, hours: 0 }, ` +
          `obtido { start: ${silence.start}, end: ${silence.end}, hours: ${silence.hours} }`,
      );
    }
  }

  // Quem responde quem (D3)
  if (stats.replyPairs.length > 20)
    fail(`replyPairs com mais de 20 pares: obtido ${stats.replyPairs.length}`);
  stats.replyPairs.forEach((pair, i) => {
    if (!names.has(pair.from) || !names.has(pair.to) || pair.from === pair.to) {
      fail(`replyPairs[${i}] com nomes inválidos: from=${show(pair.from)}, to=${show(pair.to)}`);
    }
    count(`replyPairs[${i}].count`, pair.count, 1);
    const prev = stats.replyPairs[i - 1];
    if (!prev) return;
    const tieOutOfOrder =
      prev.count === pair.count &&
      (prev.from.localeCompare(pair.from, 'pt-BR') || prev.to.localeCompare(pair.to, 'pt-BR')) > 0;
    if (prev.count < pair.count || tieOutOfOrder) {
      fail(
        `replyPairs fora de ordem em replyPairs[${i}]: ${prev.count} antes de ${pair.count} ` +
          '(esperado count desc; empate → from, to)',
      );
    }
  });
  const repeatedPairs = duplicates(stats.replyPairs.map((r) => JSON.stringify([r.from, r.to])));
  if (repeatedPairs.length) fail(`replyPairs com par repetido: ${repeatedPairs.map(show).join(', ')}`);

  // Eventos
  for (const [kind, value] of Object.entries(stats.events)) count(`events.${kind}`, value);
  if (!stats.isGroup) {
    for (const kind of ['added', 'removed', 'renamed'] as const) {
      if (stats.events[kind] > 0) {
        fail(`events.${kind} = ${stats.events[kind]} indica grupo, mas isGroup = false (D2)`);
      }
    }
  }

  // Conversa a dois
  if (stats.pair) {
    const pair = stats.pair;
    for (const field of ['starts', 'goodMorning', 'goodNight', 'loveWords'] as const) {
      const list = pair[field];
      if (list.some((c) => !names.has(c.key))) {
        fail(
          `pair.${field} com nome desconhecido: [${list
            .filter((c) => !names.has(c.key))
            .map((c) => show(c.key))
            .join(', ')}]`,
        );
      }
      const repeated = duplicates(list.map((c) => c.key));
      if (repeated.length) fail(`pair.${field} com nome repetido: ${repeated.map(show).join(', ')}`);
      list.forEach((c, i) => count(`pair.${field}[${i}] (${show(c.key)}).count`, c.count));
      for (const p of people) {
        const entries = list.filter((c) => c.key === p.name);
        if (entries.length !== 1) {
          fail(`pair.${field} [${p.name}]: esperado exatamente 1 entrada, obtido ${entries.length}`);
        }
        const value = entries[0]?.count;
        if (field === 'starts') {
          if (value !== undefined && value !== p.conversationStarts) {
            fail(
              `pair.starts ≠ conversationStarts [${p.name}]: esperado ${p.conversationStarts}, obtido ${value}`,
            );
          }
        } else if (value !== undefined && value > p.messages) {
          fail(`pair.${field} [${p.name}] > messages: ${value} > ${p.messages}`);
        }
      }
    }

    const medians = pair.medianReplyMinutes;
    if (medians.some((c) => !names.has(c.key))) {
      fail(
        `pair.medianReplyMinutes com nome desconhecido: [${medians
          .filter((c) => !names.has(c.key))
          .map((c) => show(c.key))
          .join(', ')}]`,
      );
    }
    const repeatedMedians = duplicates(medians.map((c) => c.key));
    if (repeatedMedians.length) {
      fail(`pair.medianReplyMinutes com nome repetido: ${repeatedMedians.map(show).join(', ')}`);
    }
    for (const p of people) {
      const value = medians.find((c) => c.key === p.name)?.count ?? null;
      if (value !== p.medianReplyMinutes) {
        fail(
          `pair.medianReplyMinutes incoerente [${p.name}]: esperado ${
            p.medianReplyMinutes === null ? 'sem entrada (null)' : p.medianReplyMinutes
          }, obtido ${value === null ? 'sem entrada' : show(value)}`,
        );
      }
    }

    if (pair.longestCallOrSilenceHours !== silence.hours) {
      fail(
        `pair.longestCallOrSilenceHours ≠ silêncio: esperado ${silence.hours}, ` +
          `obtido ${show(pair.longestCallOrSilenceHours)}`,
      );
    }

    // D3: dentro de cada trecho entre pausas ≥ 6 h as respostas alternam de direção.
    const [a, b] = people;
    if (a && b && people.length === 2) {
      const ab = sum(
        stats.replyPairs.filter((r) => r.from === a.name && r.to === b.name).map((r) => r.count),
      );
      const ba = sum(
        stats.replyPairs.filter((r) => r.from === b.name && r.to === a.name).map((r) => r.count),
      );
      const limit = 1 + a.conversationStarts + b.conversationStarts;
      if (Math.abs(ab - ba) > limit) {
        fail(
          `replyPairs da dupla: |respostas ${a.name}→${b.name} (${ab}) − ${b.name}→${a.name} (${ba})| = ` +
            `${Math.abs(ab - ba)}, esperado ≤ 1 + soma dos conversationStarts = ${limit} (D3)`,
        );
      }
    }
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

  report.trophies.forEach((t, i) => {
    const tag = `troféu ${show(t.id)} (trophies[${i}])`;
    if (!t.id.trim()) fail(`trophies[${i}].id vazio`);
    if (trophyIds.has(t.id)) fail(`troféu repetido: ${t.id}`);
    trophyIds.add(t.id);
    if (!nameSet.has(t.winner)) fail(`${tag}: vencedor desconhecido: ${show(t.winner)}`);
    const unknown = t.coWinners.filter((n) => !nameSet.has(n));
    if (unknown.length) fail(`${tag}: coWinners inválidos (desconhecidos): ${unknown.map(show).join(', ')}`);
    if (t.coWinners.includes(t.winner)) {
      fail(`${tag}: coWinners inválidos (contém o vencedor ${show(t.winner)})`);
    }
    const repeated = duplicates(t.coWinners);
    if (repeated.length) fail(`${tag}: coWinners inválidos (repetidos): ${repeated.map(show).join(', ')}`);
    if (!Number.isFinite(t.value)) fail(`${tag}: value: esperado número finito, obtido ${show(t.value)}`);
    const empty = (['title', 'phrase', 'valueLabel', 'emoji'] as const).filter((field) => !t[field].trim());
    if (empty.length) fail(`${tag}: texto vazio em ${empty.join(', ')}`);
  });

  const profileNames = report.profiles.map((p) => p.name);
  if (profileNames.join('\u0000') !== names.join('\u0000')) {
    fail(
      `profiles deve ter um perfil por pessoa, na ordem de stats.people: esperado [${names.join(', ')}], ` +
        `obtido [${profileNames.join(', ')}]`,
    );
  }
  for (const profile of report.profiles) {
    const repeated = duplicates(profile.trophyIds);
    if (repeated.length) fail(`[${profile.name}] trophyIds repetidos: ${repeated.map(show).join(', ')}`);
    for (const id of profile.trophyIds) {
      const trophy = report.trophies.find((t) => t.id === id);
      if (!trophy) fail(`[${profile.name}] trophyId desconhecido: ${id}`);
      else if (trophy.winner !== profile.name && !trophy.coWinners.includes(profile.name)) {
        fail(`[${profile.name}] listado em ${id} sem ter ganhado (vencedor: ${show(trophy.winner)})`);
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
