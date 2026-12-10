import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { PageError } from './PageError.tsx';

function Boom(): never {
  throw new Error('dado estranho');
}

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('ErrorBoundary (item 1)', () => {
  it('mostra o fallback em vez de tela branca e registra só no console local', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary fallback={<PageError />}>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Algo travou por aqui' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar para o início' })).toHaveAttribute('href', '/');
    expect(log).toHaveBeenCalled();
  });

  it('sem erro, mostra os filhos', () => {
    render(
      <ErrorBoundary fallback={<p>erro</p>}>
        <p>tudo certo</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('tudo certo')).toBeInTheDocument();
  });

  it('no App, o boundary por rota (key = caminho) não atrapalha a navegação', () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    window.history.replaceState(null, '', '/');
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    fireEvent.click(within(nav).getByRole('link', { name: 'Criar resenha' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Criar resenha');
  });
});
