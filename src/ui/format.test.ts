import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDateTime,
  formatHours,
  formatIsoDay,
  formatMinutes,
  formatMonthLong,
  formatMonthShort,
  formatNumber,
  formatPercent,
  plural,
  share,
  weekdayOfIsoDay,
} from './format.ts';

describe('format', () => {
  it('números e plural em pt-BR', () => {
    expect(formatNumber(32481)).toBe('32.481');
    expect(plural(1, 'mensagem', 'mensagens')).toBe('1 mensagem');
    expect(plural(2400, 'mensagem', 'mensagens')).toBe('2.400 mensagens');
  });

  it('porcentagem: "<1%" para fatias pequenas, nunca "100%" abaixo de 1, "—" se inválida (U3)', () => {
    expect(formatPercent(0.374)).toBe('37%');
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(0.003)).toBe('<1%');
    expect(formatPercent(0.007)).toBe('<1%');
    expect(formatPercent(0.01)).toBe('1%');
    expect(formatPercent(0.996)).toBe('>99%');
    expect(formatPercent(1)).toBe('100%');
    expect(formatPercent(Number.NaN)).toBe('—');
    expect(formatPercent(Number.POSITIVE_INFINITY)).toBe('—');
  });

  it('valores não finitos viram "—" em números e datas (U3, item 1)', () => {
    expect(formatNumber(Number.NaN)).toBe('—');
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('—');
    expect(plural(Number.NaN, 'mensagem', 'mensagens')).toBe('— mensagens');
    expect(formatDate(Number.NaN)).toBe('—');
    expect(formatDateTime(Number.NaN)).toBe('—');
    expect(formatHours(Number.NaN)).toBe('—');
    expect(share(1, Number.NaN)).toBeNaN();
    expect(share(1, 0)).toBe(0);
  });

  it('datas usam o horário de parede (UTC), sem depender do fuso', () => {
    // 23h48 de parede no último dia: num fuso negativo, getDate() local daria o dia errado.
    expect(formatDate(Date.UTC(2026, 10, 30, 23, 48))).toBe('30 de nov. de 2026');
    expect(formatDate(Date.UTC(2025, 11, 1, 0, 5))).toBe('1 de dez. de 2025');
    expect(formatIsoDay('2026-02-16')).toBe('16 de fev. de 2026');
    expect(weekdayOfIsoDay('2026-02-16')).toBe('segunda-feira');
    expect(formatIsoDay('lixo')).toBe('lixo');
  });

  it('meses', () => {
    expect(formatMonthShort('2026-02')).toBe('fev');
    expect(formatMonthLong('2026-02')).toBe('fevereiro de 2026');
  });

  it('durações', () => {
    expect(formatMinutes(0)).toBe('menos de 1 min');
    expect(formatMinutes(2.5)).toBe('2,5 min');
    expect(formatMinutes(80)).toBe('1 h 20 min');
    expect(formatMinutes(120)).toBe('2 h');
    expect(formatMinutes(Number.NaN)).toBe('—');
    expect(formatHours(0)).toBe('0 h');
    // Silêncio curto aparece em minutos, não como "0 h".
    expect(formatHours(2 / 60)).toBe('2 min');
    expect(formatHours(0.9995)).toBe('1 h');
    expect(formatMinutes(59.94)).toBe('59,9 min');
    expect(formatMinutes(60.4)).toBe('1 h');
    expect(formatHours(47.96)).toBe('2 dias');
    expect(formatHours(38.5)).toBe('38,5 h');
    expect(formatHours(54)).toBe('2 dias e 6 h');
    expect(formatHours(72)).toBe('3 dias');
  });
});
