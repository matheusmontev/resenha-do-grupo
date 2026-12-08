import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Report } from '../../core/types.ts';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { ReportView } from './ReportView.tsx';

const cloneReport = (r: Report): Report => structuredClone(r);
const section = (id: string) => document.querySelector<HTMLElement>(`[data-section="${id}"]`)!;

afterEach(() => vi.restoreAllMocks());

describe('ciclo 3: mapa de calor com valores inválidos', () => {
  function withBadHeatmap() {
    const r = cloneReport(reportGrupo);
    r.stats.heatmap = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
    r.stats.heatmap[0]![4] = Number.NaN;
    r.stats.heatmap[1]![4] = 20;
    r.stats.heatmap[2]![4] = Number.POSITIVE_INFINITY;
    r.stats.heatmap[3]![5] = 1;
    r.stats.heatmap[4]![6] = -3;
    return r;
  }

  it('tabela mostra "—" nas células inválidas e o valor nas válidas', () => {
    render(<ReportView report={withBadHeatmap()} />);
    const table = within(section('ritmo')).getByRole('table', { name: /Mensagens por dia da semana/ });
    const cell = (row: number, hour: number) =>
      within(table).getAllByRole('row')[row + 1]!.querySelectorAll('td')[hour]!.textContent;
    expect(cell(0, 4)).toBe('—');
    expect(cell(1, 4)).toBe('20');
    expect(cell(2, 4)).toBe('—');
    expect(cell(3, 5)).toBe('1');
    expect(cell(4, 6)).toBe('—');
    expect(cell(5, 0)).toBe('0');
  });

  it('resumo e rótulo acessível escolhem o pico só entre valores finitos (4h, com 20)', () => {
    render(<ReportView report={withBadHeatmap()} />);
    const ritmo = section('ritmo');
    expect(ritmo.textContent).not.toMatch(/NaN|Infinity/);
    expect(ritmo).toHaveTextContent('Horário nobre: 4h.');
    const heat = within(ritmo)
      .getAllByRole('img')
      .find((el) => el.tagName.toLowerCase() === 'svg' && el.classList.contains('heatmap-svg'))!;
    const label = heat.getAttribute('aria-label') ?? '';
    expect(label).not.toMatch(/NaN|Infinity/);
    expect(label).toMatch(/4h/);
    expect(label).toMatch(/20/);
    expect(label).not.toMatch(/5h/);
  });
});

describe('ciclo 3: frente a frente sem comparação possível', () => {
  function rowFor(a: number, b: number) {
    const r = cloneReport(reportDupla);
    r.stats.people[0]!.media.audio = a;
    r.stats.people[1]!.media.audio = b;
    render(<ReportView report={r} />);
    return within(section('frente-a-frente')).getByText('Áudios').closest('.duel-row')!;
  }

  it('[NaN, Infinity] deixa a barra vazia', () => {
    const row = rowFor(Number.NaN, Number.POSITIVE_INFINITY);
    expect(row.querySelector('.duel-bar-empty')).not.toBeNull();
    expect(row.querySelector('.duel-bar-a')).toBeNull();
    expect(row.textContent).not.toMatch(/NaN|Infinity/);
  });

  it('[NaN, 0] deixa a barra vazia (o zero não ganha a barra inteira)', () => {
    const row = rowFor(Number.NaN, 0);
    expect(row.querySelector('.duel-bar-empty')).not.toBeNull();
  });

  it('[NaN, 5] continua dando a barra inteira ao lado com dado', () => {
    const row = rowFor(Number.NaN, 5);
    expect(row.querySelector<HTMLElement>('.duel-bar-a')!.style.width).toBe('0%');
  });

  it('[0, 0] (os dois com dado) continua dividindo ao meio', () => {
    const row = rowFor(0, 0);
    expect(row.querySelector<HTMLElement>('.duel-bar-a')!.style.width).toBe('50%');
  });
});

describe('ciclo 3: sumário leva até uma seção que quebrou', () => {
  it('o aviso de erro tem as âncoras da seção e o botão do sumário põe o foco no título dele', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = cloneReport(reportGrupo);
    // Força a seção Ritmo a quebrar: `byMonth` que não é lista.
    (r.stats as unknown as { byMonth: unknown }).byMonth = null;
    render(<ReportView report={r} />);
    const fallback = document.querySelector<HTMLElement>('[data-section-error="ritmo"]')!;
    expect(fallback).not.toBeNull();
    expect(fallback.getAttribute('data-section')).toBe('ritmo');
    const toc = screen.getByRole('navigation', { name: 'Seções do relatório' });
    const button = within(toc).getByRole('button', { name: 'Ritmo' });
    fireEvent.click(button);
    expect(document.activeElement).toBe(document.getElementById('secao-ritmo'));
    expect(fallback.contains(document.activeElement)).toBe(true);
  });
});
