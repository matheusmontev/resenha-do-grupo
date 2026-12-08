import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Report } from '../../core/types.ts';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { cloneReport } from '../testing/reports.ts';
import { ReportView } from './ReportView.tsx';

// Seção que renderizou de verdade (o aviso de erro também tem `data-section`, para o sumário: ciclo 3).
const section = (id: string) =>
  document.querySelector<HTMLElement>(`[data-section="${id}"]:not([data-section-error])`);
const widths = (root: Element, selector: string) =>
  [...root.querySelectorAll<HTMLElement>(selector)].map((el) => el.style.width);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ciclo 2: erros não derrubam a página (item 1)', () => {
  it('range.start NaN: a capa mostra "—" em vez de quebrar', () => {
    const r = cloneReport(reportGrupo);
    r.stats.range.start = Number.NaN;
    r.stats.longestSilence.start = Number.NaN;
    render(<ReportView report={r} />);
    expect(within(section('capa')!).getByText(/De — a 30 de nov\. de 2026/)).toBeInTheDocument();
    expect(within(section('marcos')!).getByText(/De — até/)).toBeInTheDocument();
  });

  it('uma seção que quebra vira um aviso; as outras continuam', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = cloneReport(reportGrupo);
    (r.stats as unknown as Record<string, unknown>).byMonth = undefined;
    render(<ReportView report={r} />);
    expect(section('ritmo')).toBeNull();
    expect(document.querySelector('[data-section-error="ritmo"]')).toHaveTextContent(
      'Não deu para mostrar Ritmo',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Pódio da falação' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Marcos' })).toBeInTheDocument();
  });

  it('um relatório novo recomeça a seção que tinha quebrado', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = cloneReport(reportGrupo);
    (broken.stats as unknown as Record<string, unknown>).byMonth = undefined;
    const { rerender } = render(<ReportView report={broken} />);
    expect(section('ritmo')).toBeNull();
    rerender(<ReportView report={cloneReport(reportGrupo)} />);
    expect(section('ritmo')).not.toBeNull();
  });
});

describe('ciclo 2: gráficos e picos (itens 3, 4, 7)', () => {
  it('tudo zerado não inventa "dia preferido" nem "horário nobre"', () => {
    const r = cloneReport(reportGrupo);
    r.stats.byMonth = [{ key: '2026-01', count: 0 }];
    r.stats.byWeekday = [0, 0, 0, 0, 0, 0, 0];
    r.stats.heatmap = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
    render(<ReportView report={r} />);
    const ritmo = section('ritmo')!;
    expect(ritmo).not.toHaveTextContent('Dia preferido');
    expect(ritmo).not.toHaveTextContent('Horário nobre');
    expect(ritmo).not.toHaveTextContent('mês mais agitado');
    const [months, weekdays, heat] = within(ritmo).getAllByRole('img');
    expect(months).toHaveAccessibleName(/sem mensagens registradas/);
    expect(months).not.toHaveAccessibleName(/Pico/);
    expect(weekdays).toHaveAccessibleName(/sem dados/);
    expect(heat).toHaveAccessibleName(/sem dados/);
  });

  it('NaN numa coluna não zera as outras (U3)', () => {
    const r = cloneReport(reportGrupo);
    r.stats.byMonth[2]!.count = Number.NaN;
    render(<ReportView report={r} />);
    const [months] = within(section('ritmo')!).getAllByRole('img');
    const heights = [...months!.querySelectorAll('rect')].map((rect) => Number(rect.getAttribute('height')));
    expect(heights[2]).toBe(0);
    expect(heights.filter((h) => h > 0)).toHaveLength(11);
    expect(heights.every((h) => Number.isFinite(h))).toBe(true);
  });

  it('mapa de calor: tabela dia × hora com todos os valores, e rótulos dos dias posicionados por linha', () => {
    render(<ReportView report={reportGrupo} />);
    const ritmo = section('ritmo')!;
    const table = within(ritmo).getByRole('table', { name: /hora do dia/ });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(8);
    expect(within(rows[1]!).getByRole('rowheader')).toHaveTextContent('domingo');
    expect(within(rows[1]!).getAllByRole('cell')).toHaveLength(24);
    const sunday9h = reportGrupo.stats.heatmap[0]![9]!;
    expect(within(rows[1]!).getAllByRole('cell')[9]).toHaveTextContent(sunday9h.toLocaleString('pt-BR'));
    const tops = [...ritmo.querySelectorAll<HTMLElement>('.heatmap-days span')].map((s) => s.style.top);
    expect(tops).toHaveLength(7);
    expect(parseFloat(tops[0]!)).toBeCloseTo((0.5 / 7) * 100, 3);
    expect(parseFloat(tops[6]!)).toBeCloseTo((6.5 / 7) * 100, 3);
  });

  it('a intensidade do mapa de calor cresce com o valor', () => {
    const r = cloneReport(reportGrupo);
    r.stats.heatmap = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
    r.stats.heatmap[1]![10] = 1;
    r.stats.heatmap[1]![11] = 4;
    r.stats.heatmap[1]![12] = 16;
    render(<ReportView report={r} />);
    const heat = within(section('ritmo')!).getByRole('img', { name: /Mapa de calor/ });
    const cells = [...heat.querySelectorAll<SVGElement>('rect:not(.heat-cell-empty)')];
    const opacity = cells.map((c) => Number(c.style.fillOpacity));
    expect(opacity).toHaveLength(3);
    expect(opacity[0]!).toBeLessThan(opacity[1]!);
    expect(opacity[1]!).toBeLessThan(opacity[2]!);
    expect(opacity[2]).toBe(1);
  });

  it('dupla dez/2025–dez/2026: o ano 2026 aparece mesmo com o rótulo de jan pulado', () => {
    render(<ReportView report={reportDupla} />);
    const labels = section('ritmo')!.querySelector('.col-chart-labels')!;
    const spans = [...labels.children];
    expect(spans[1]!.querySelector('small')).toHaveTextContent('2026');
    // O rótulo do mês foi pulado (passo 2), mas a linha continua alinhada com um espaço.
    expect(spans[1]!.textContent).toBe(' 2026');
  });
});

describe('ciclo 2: barras e valores inválidos (item 9, U3)', () => {
  it('um NaN no ranking vira "—" sem zerar as outras barras; valor 0 = barra vazia', () => {
    const r = cloneReport(reportGrupo);
    r.stats.people[1]!.messages = Number.NaN;
    r.stats.people[2]!.messages = 0;
    render(<ReportView report={r} />);
    const all = screen.getByRole('list', { name: 'Mensagens por pessoa' });
    const items = within(all).getAllByRole('listitem');
    expect(items[1]).toHaveTextContent('— msgs (—)');
    const w = widths(all, '.rank-fill');
    expect(w[0]).toBe('100%');
    expect(w[1]).toBe('0%');
    expect(w[2]).toBe('0%');
    expect(parseFloat(w[3]!)).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
  });

  it('tempo de resposta mediano 0 não ganha barra mínima', () => {
    const r = cloneReport(reportGrupo);
    r.stats.people[0]!.medianReplyMinutes = 0;
    render(<ReportView report={r} />);
    const ranking = within(section('interacao')!).getByRole('list', { name: /Tempo mediano de resposta/ });
    expect(within(ranking).getAllByRole('listitem')[0]).toHaveTextContent('menos de 1 min');
    expect(widths(ranking, '.rank-fill')[0]).toBe('0%');
  });

  it('frente a frente: valor NaN aparece como "—" e a barra vai toda para o outro lado', () => {
    const r = cloneReport(reportDupla);
    r.stats.people[0]!.media.audio = Number.NaN;
    render(<ReportView report={r} />);
    const row = within(section('frente-a-frente')!).getByText('Áudios').closest('.duel-row')!;
    expect(row).toHaveTextContent('Larissa Prado: —');
    expect(row.querySelector<HTMLElement>('.duel-bar-a')!.style.width).toBe('0%');
  });
});

describe('ciclo 2: interação, marcos e sumário (itens 10, 14, 15)', () => {
  it('"Entra e sai" conta as trocas de nome', () => {
    const r = cloneReport(reportGrupo);
    r.stats.events = { joined: 0, left: 0, added: 0, removed: 0, renamed: 2 };
    render(<ReportView report={r} />);
    const marcos = section('marcos')!;
    expect(marcos).toHaveTextContent('2 movimentações');
    expect(marcos).toHaveTextContent('2 trocas de nome.');
  });

  it('empate em "quem mais apagou" mostra todos os empatados', () => {
    const r = cloneReport(reportGrupo);
    for (const p of r.stats.people) p.deleted = 1;
    r.stats.people[3]!.deleted = 9;
    r.stats.people[5]!.deleted = 9;
    render(<ReportView report={r} />);
    expect(section('marcos')).toHaveTextContent(
      `Empate entre ${r.stats.people[3]!.name} e ${r.stats.people[5]!.name}, com 9 cada.`,
    );
  });

  it('ninguém puxou conversa: mensagem própria no lugar do ranking vazio', () => {
    const r = cloneReport(reportGrupo);
    for (const p of r.stats.people) p.conversationStarts = 0;
    render(<ReportView report={r} />);
    const inter = section('interacao')!;
    expect(within(inter).queryByRole('list', { name: 'Quem mais puxa conversa' })).not.toBeInTheDocument();
    expect(inter).toHaveTextContent('Ninguém precisou quebrar um silêncio de 6 horas');
  });

  it('pares cujos nomes formariam a mesma chave aparecem os dois', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = cloneReport(reportGrupo);
    r.stats.replyPairs = [
      { from: 'a→b', to: 'c', count: 5 },
      { from: 'a', to: 'b→c', count: 4 },
    ];
    render(<ReportView report={r} />);
    const list = screen.getByRole('list', { name: 'Duplas que mais trocam respostas' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(errors).not.toHaveBeenCalledWith(
      expect.stringContaining('same key'),
      expect.anything(),
      expect.anything(),
    );
  });

  it('dupla com menos de 2 pessoas: o sumário não lista "Frente a frente"', () => {
    const r: Report = cloneReport(reportDupla);
    r.stats.people = r.stats.people.slice(0, 1);
    render(<ReportView report={r} />);
    const toc = screen.getByRole('navigation', { name: 'Seções do relatório' });
    expect(within(toc).queryByRole('button', { name: 'Frente a frente' })).not.toBeInTheDocument();
    expect(section('frente-a-frente')).toBeNull();
  });

  it('silêncio curto aparece em minutos', () => {
    const r = cloneReport(reportGrupo);
    r.stats.longestSilence = {
      start: r.stats.range.start,
      end: r.stats.range.start + 120_000,
      hours: 2 / 60,
    };
    render(<ReportView report={r} />);
    expect(within(section('marcos')!).getByText('2 min')).toBeInTheDocument();
  });
});
