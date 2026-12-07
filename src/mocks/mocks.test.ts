import { describe, expect, it, vi } from 'vitest';
import { checkChatStats, checkReport, mediaTotal } from '../core/invariants.ts';
import type { Report } from '../core/types.ts';
import {
  buildProfiles,
  buildReport,
  buildTrophies,
  distribute,
  type ChatSpec,
  type TrophySpec,
} from './build.ts';
import { reportDupla, reportGrupo } from './index.ts';

const clone = (report: Report): Report => structuredClone(report);

describe('mocks de relatório', () => {
  it.each([
    ['grupo', reportGrupo],
    ['dupla', reportDupla],
  ])('%s é coerente (somas, tamanhos, troféus e perfis)', (_, report) => {
    expect(checkReport(report)).toEqual([]);
  });

  it('grupo tem ~12 pessoas, ~1 ano e sem pair', () => {
    const { stats } = reportGrupo;
    expect(stats.isGroup).toBe(true);
    expect(stats.people).toHaveLength(12);
    expect(stats.range.days).toBeGreaterThanOrEqual(360);
    expect(stats.byMonth).toHaveLength(12);
    expect(stats.pair).toBeUndefined();
    expect(stats.topWords).toHaveLength(30);
    expect(stats.topEmojis).toHaveLength(20);
    expect(stats.replyPairs).toHaveLength(20);
  });

  it('dupla tem 2 pessoas e pair preenchido', () => {
    const { stats } = reportDupla;
    expect(stats.isGroup).toBe(false);
    expect(stats.people.map((p) => p.name)).toEqual(['Larissa Prado', 'Gustavo Nery']);
    expect(stats.pair?.starts).toHaveLength(2);
    expect(stats.pair?.longestCallOrSilenceHours).toBe(stats.longestSilence.hours);
  });

  it('cobre casos de borda para a UI: empate, telefone, nome longo e reply null', () => {
    const editor = reportGrupo.trophies.find((t) => t.id === 'editor');
    expect(editor?.coWinners).toHaveLength(1);
    const names = reportGrupo.stats.people.map((p) => p.name);
    expect(names).toContain('+55 21 90000-1234');
    expect(names.some((n) => n.length > 20)).toBe(true);
    expect(reportGrupo.stats.people.some((p) => p.medianReplyMinutes === null)).toBe(true);
  });

  it('tem ~10 troféus no grupo, com frases e valores formatados em pt-BR', () => {
    expect(reportGrupo.trophies.length).toBeGreaterThanOrEqual(10);
    const tagarela = reportGrupo.trophies.find((t) => t.id === 'tagarela');
    expect(tagarela?.winner).toBe(reportGrupo.stats.people[0]?.name);
    expect(tagarela?.valueLabel).toBe('8.920 mensagens');
  });

  it('é determinístico (mesma saída a cada import)', async () => {
    vi.resetModules();
    const again = await import('./report-grupo.ts');
    expect(again.reportGrupo).not.toBe(reportGrupo);
    expect(again.reportGrupo).toEqual(reportGrupo);
  });

  it('mediaTotal soma todos os tipos de mídia', () => {
    const person = reportGrupo.stats.people[0]!;
    expect(mediaTotal(person)).toBe(310 + 45 + 220 + 640 + 35 + 12 + 18);
  });
});

describe('checkChatStats / checkReport detectam inconsistências', () => {
  it('total de mensagens que não bate com as pessoas', () => {
    const r = clone(reportGrupo);
    r.stats.totals.messages += 1;
    expect(checkChatStats(r.stats).join('\n')).toMatch(/totals\.messages/);
  });

  it('heatmap com tamanho errado', () => {
    const r = clone(reportGrupo);
    r.stats.heatmap.pop();
    expect(checkChatStats(r.stats).join('\n')).toMatch(/heatmap deve ser 7×24/);
  });

  it('byHour que não soma messages', () => {
    const r = clone(reportGrupo);
    r.stats.people[0]!.byHour[3]! += 1;
    expect(checkChatStats(r.stats).join('\n')).toMatch(/soma de byHour ≠ messages/);
  });

  it('mês faltando em byMonth', () => {
    const r = clone(reportGrupo);
    r.stats.byMonth.splice(3, 1);
    expect(checkChatStats(r.stats).join('\n')).toMatch(/byMonth/);
  });

  it('dupla sem pair', () => {
    const r = clone(reportDupla);
    delete r.stats.pair;
    expect(checkChatStats(r.stats)).toContain('conversa a dois sem pair');
  });

  it('troféu com vencedor que não está no grupo', () => {
    const r = clone(reportGrupo);
    r.trophies[0]!.winner = 'Pessoa Inexistente';
    expect(checkReport(r).join('\n')).toMatch(/vencedor desconhecido/);
  });

  it('perfil que não lista um troféu que ganhou', () => {
    const r = clone(reportGrupo);
    r.profiles[0]!.trophyIds = [];
    expect(checkReport(r).join('\n')).toMatch(/perfil sem o troféu/);
  });
});

describe('distribute', () => {
  it('reparte o total exato proporcionalmente', () => {
    expect(distribute(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(distribute(7, [0, 2, 5])).toEqual([0, 2, 5]);
    expect(distribute(5, [0, 0])).toEqual([0, 0]);
  });
});

describe('build.ts lança erro claro em vez de gerar dado corrompido', () => {
  const spec = (metric: TrophySpec['metric']): TrophySpec => ({
    id: 'teste',
    emoji: '🧪',
    title: 'Teste',
    phrase: 'Frase.',
    metric,
    label: (v) => String(v),
  });

  it('buildTrophies: ninguém pontua', () => {
    expect(() => buildTrophies(reportGrupo.stats, [spec(() => null)])).toThrow(
      'Troféu "teste": ninguém pontua (todas as métricas são null)',
    );
  });

  it.each([Number.NaN, Infinity])('buildTrophies: métrica não finita (%s)', (value) => {
    expect(() => buildTrophies(reportGrupo.stats, [spec(() => value)])).toThrow(
      /métrica não finita para Ana Clara Ribeiro/,
    );
  });

  it('buildPerson: mídias + apagadas > mensagens', () => {
    const chat = {
      people: [{ name: 'Fulana', messages: 1, media: { image: 1 }, deleted: 1 }],
    } as unknown as ChatSpec;
    expect(() => buildReport(chat, [])).toThrow('Ficha de Fulana: mídias (1) + apagadas (1) > mensagens (1)');
  });

  it('buildProfiles: ficha faltando', () => {
    expect(() => buildProfiles(reportGrupo.stats, [], reportGrupo.trophies)).toThrow(
      'Perfil de exemplo: falta a ficha de "Ana Clara Ribeiro"',
    );
  });
});

describe('mocks seguem D3 (respostas)', () => {
  it('quem tem medianReplyMinutes null não aparece como quem responde', () => {
    const nunca = reportGrupo.stats.people.filter((p) => p.medianReplyMinutes === null).map((p) => p.name);
    expect(nunca).toEqual(['+55 21 90000-1234']);
    expect(reportGrupo.stats.replyPairs.some((r) => nunca.includes(r.from))).toBe(false);
  });

  it('dupla: as duas direções diferem no máximo pela soma dos inícios', () => {
    const [a, b] = reportDupla.stats.replyPairs;
    const starts = reportDupla.stats.people.reduce((acc, p) => acc + p.conversationStarts, 0);
    expect(Math.abs(a!.count - b!.count)).toBeLessThanOrEqual(1 + starts);
  });
});
