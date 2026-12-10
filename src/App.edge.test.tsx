import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.tsx';
import { navigate } from './ui/router/router.ts';

function renderAt(path: string) {
  window.history.replaceState(null, '', path);
  return render(<App />);
}

const h1 = () => screen.getByRole('heading', { level: 1 });

/** `history.back()` real: no jsdom o popstate chega de forma assíncrona. */
async function goBack() {
  await act(async () => {
    const done = new Promise<void>((resolve) =>
      window.addEventListener('popstate', () => resolve(), { once: true }),
    );
    window.history.back();
    await done;
  });
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('roteador e App: casos extras (testador)', () => {
  it('voltar de verdade (history.back) depois de navegar por links', async () => {
    renderAt('/');
    fireEvent.click(screen.getByRole('link', { name: 'Ver um exemplo' }));
    fireEvent.click(screen.getByRole('link', { name: 'Conversa a dois' }));
    expect(window.location.pathname).toBe('/exemplo/dupla');
    expect(h1()).toHaveTextContent('Larissa');
    await goBack();
    expect(window.location.pathname).toBe('/exemplo');
    expect(h1()).toHaveTextContent('Churrasco de Domingo');
    await goBack();
    expect(h1()).toHaveTextContent('Sua conversa do WhatsApp vira retrospectiva');
  });

  it('navigate com replace não empilha no histórico', () => {
    renderAt('/');
    const before = window.history.length;
    act(() => navigate('/estudio', { replace: true }));
    expect(window.history.length).toBe(before);
    expect(h1()).toHaveTextContent('Criar resenha');
  });

  it.each([
    ['/exemplo/dupla/', 'Larissa'],
    ['/exemplo/dupla#qualquer', 'Larissa'],
    ['/exemplo?origem=teste', 'Churrasco de Domingo'],
    ['/exemplo/', 'Churrasco de Domingo'],
  ])('%s abre a página certa', (path, title) => {
    renderAt(path);
    expect(h1()).toHaveTextContent(title);
  });

  it.each(['/Exemplo', '/exemplo/trio', '/r/x', '/R', '/Relatorio', '/relatorio/x', '/estudio/x'])(
    '%s é 404',
    (path) => {
      renderAt(path);
      expect(h1()).toHaveTextContent('Essa página saiu do grupo');
      expect(document.title).toBe('Página não encontrada · Resenha do Grupo');
    },
  );

  it('o 404 leva a Criar resenha', () => {
    renderAt('/nada');
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: 'Criar resenha' }));
    expect(window.location.pathname).toBe('/estudio');
    expect(h1()).toHaveTextContent('Criar resenha');
  });

  it('trocar só o # não remonta a página nem perde o estado', () => {
    renderAt('/estudio');
    fireEvent.click(screen.getByRole('button', { name: 'Android' }));
    expect(screen.getByRole('button', { name: 'Android' })).toHaveAttribute('aria-pressed', 'true');
    act(() => {
      window.history.replaceState(null, '', '/estudio#abc');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('button', { name: 'Android' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('"Pular para o conteúdo" foca o <main> sem mexer no #', () => {
    renderAt('/r#dados-do-relatorio');
    fireEvent.click(screen.getByRole('link', { name: 'Pular para o conteúdo' }));
    expect(screen.getByRole('main')).toHaveFocus();
    expect(window.location.hash).toBe('#dados-do-relatorio');
  });

  it('o menu marca a página atual com aria-current, inclusive em /exemplo/dupla', () => {
    renderAt('/exemplo/dupla');
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    expect(within(nav).getByRole('link', { name: 'Exemplo' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Criar resenha' })).not.toHaveAttribute('aria-current');
  });

  it('a marca do cabeçalho volta para o início e o título da aba muda', () => {
    renderAt('/estudio');
    expect(document.title).toBe('Criar resenha · Resenha do Grupo');
    fireEvent.click(screen.getByRole('link', { name: 'Resenha do Grupo, página inicial' }));
    expect(window.location.pathname).toBe('/');
    expect(document.title).toBe('Resenha do Grupo');
  });

  it('clique com Shift, Alt e Meta também não é interceptado', () => {
    renderAt('/');
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener('click', stop);
    for (const mod of [{ shiftKey: true }, { altKey: true }, { metaKey: true }]) {
      fireEvent.click(screen.getByRole('link', { name: 'Ver um exemplo' }), mod);
    }
    document.removeEventListener('click', stop);
    expect(window.location.pathname).toBe('/');
  });

  it('o gráfico mensal do exemplo de dupla (dez/2025 a dez/2026) mostra o ano 2026', () => {
    renderAt('/exemplo/dupla');
    const ritmo = document.querySelector('[data-section="ritmo"]')!;
    const years = [...ritmo.querySelectorAll('.col-chart-labels small')].map((s) => s.textContent);
    expect(years).toContain('2026');
  });
});
