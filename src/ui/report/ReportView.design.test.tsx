import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { bigGroup } from '../testing/reports.ts';
import { ReportView } from './ReportView.tsx';

const section = (id: string) => document.querySelector<HTMLElement>(`[data-section="${id}"]`)!;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('capa: números da capa', () => {
  it('cada número leva o próprio tamanho (`--chars`) para encolher em vez de quebrar', () => {
    render(<ReportView report={reportGrupo} />);
    const words = within(section('capa')).getByText('palavras').closest<HTMLElement>('.cover-fact')!;
    expect(words.style.getPropertyValue('--chars')).toBe(String('216.141'.length));
  });
});

describe('sumário fixo', () => {
  it('marca a seção que está na tela com aria-current', () => {
    let notify: (entries: Partial<IntersectionObserverEntry>[]) => void = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: Partial<IntersectionObserverEntry>[]) => void) {
          notify = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<ReportView report={reportGrupo} />);
    const toc = screen.getByRole('navigation', { name: 'Seções do relatório' });
    expect(within(toc).getByRole('button', { name: 'Ritmo' })).not.toHaveAttribute('aria-current');
    act(() => notify([{ target: section('ritmo'), isIntersecting: true }]));
    expect(within(toc).getByRole('button', { name: 'Ritmo' })).toHaveAttribute('aria-current', 'true');
    act(() =>
      notify([
        { target: section('ritmo'), isIntersecting: false },
        { target: section('marcos'), isIntersecting: true },
      ]),
    );
    expect(within(toc).getByRole('button', { name: 'Ritmo' })).not.toHaveAttribute('aria-current');
    expect(within(toc).getByRole('button', { name: 'Marcos' })).toHaveAttribute('aria-current', 'true');
  });

  it('o conteúdo extra (botão do story) fica entre a capa e o sumário', () => {
    render(<ReportView report={reportGrupo} afterCover={<button type="button">Story</button>} />);
    const story = screen.getByRole('button', { name: 'Story' });
    const toc = screen.getByRole('navigation', { name: 'Seções do relatório' });
    expect(section('capa').compareDocumentPosition(story) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(story.compareDocumentPosition(toc) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('troféus recolhidos', () => {
  it('mostra 6 e abre o resto no botão', () => {
    render(<ReportView report={reportGrupo} />);
    const trophies = section('trofeus');
    const total = reportGrupo.trophies.length;
    expect(total).toBeGreaterThan(8);
    expect(within(trophies).getAllByRole('heading', { level: 3 })).toHaveLength(6);
    const more = within(trophies).getByRole('button', { name: `Ver todos os troféus (${total})` });
    fireEvent.click(more);
    expect(within(trophies).getAllByRole('heading', { level: 3 })).toHaveLength(total);
    expect(more).toHaveAttribute('aria-expanded', 'true');
  });

  it('com poucos troféus, nada fica escondido', () => {
    const r = { ...reportGrupo, trophies: reportGrupo.trophies.slice(0, 8) };
    render(<ReportView report={r} />);
    expect(within(section('trofeus')).getAllByRole('heading', { level: 3 })).toHaveLength(8);
    expect(within(section('trofeus')).queryByRole('button', { name: /Ver todos/ })).not.toBeInTheDocument();
  });
});

describe('encontrar pessoa nos perfis', () => {
  it('escolher alguém recolhido abre a lista e põe o foco no nome', () => {
    const r = bigGroup(reportGrupo, 20);
    render(<ReportView report={r} />);
    const profiles = section('perfis');
    const last = r.profiles.at(-1)!.name;
    expect(within(profiles).queryByRole('heading', { level: 3, name: last })).not.toBeInTheDocument();
    fireEvent.change(within(profiles).getByRole('combobox', { name: 'Encontrar pessoa' }), {
      target: { value: String(r.profiles.length - 1) },
    });
    expect(within(profiles).getByRole('heading', { level: 3, name: last })).toHaveFocus();
  });

  it('escolher alguém já visível só leva até a pessoa', () => {
    render(<ReportView report={reportGrupo} />);
    const profiles = section('perfis');
    fireEvent.change(within(profiles).getByRole('combobox', { name: 'Encontrar pessoa' }), {
      target: { value: '1' },
    });
    const name = reportGrupo.profiles[1]!.name;
    expect(within(profiles).getByRole('heading', { level: 3, name })).toHaveFocus();
    expect(within(profiles).getByRole('button', { name: /Ver todos os perfis/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('conversa a dois não precisa do seletor', () => {
    render(<ReportView report={reportDupla} />);
    expect(screen.queryByRole('combobox', { name: 'Encontrar pessoa' })).not.toBeInTheDocument();
  });
});
