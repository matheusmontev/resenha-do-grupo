import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatHours, formatMinutes, weekdayOfIsoDay } from './format.ts';

describe('format: arredondamento de durações (testador)', () => {
  it('formatMinutes nunca mostra "60 min" dentro de uma hora', () => {
    // Mediana de quantidade par de respostas costuma terminar em ,5 (ex.: 119,5 min).
    expect(formatMinutes(119.6)).toBe('2 h');
    expect(formatMinutes(179.5)).toBe('3 h');
  });

  it('formatMinutes perto de 60 vira "1 h", não "60 min"', () => {
    expect(formatMinutes(59.96)).toBe('1 h');
  });

  it('formatHours nunca mostra "24 h" junto com dias', () => {
    expect(formatHours(71.6)).toBe('3 dias');
    expect(formatHours(95.5)).toBe('4 dias');
  });
});

describe('format: independe do fuso do processo (rode com TZ=America/Sao_Paulo e TZ=Asia/Tokyo)', () => {
  it('data e hora de parede ficam iguais em qualquer TZ', () => {
    expect(formatDateTime(Date.UTC(2026, 7, 10, 1, 12))).toBe('10 de ago. de 2026, 01:12');
    expect(formatDateTime(Date.UTC(2026, 7, 11, 15, 42))).toBe('11 de ago. de 2026, 15:42');
    expect(formatDate(Date.UTC(2026, 0, 1, 0, 0))).toBe('1 de jan. de 2026');
    expect(formatDate(Date.UTC(2025, 11, 31, 23, 59))).toBe('31 de dez. de 2025');
    expect(weekdayOfIsoDay('2026-01-01')).toBe('quinta-feira');
  });
});
