import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.tsx';
import { ROUTE_PATHS } from '../../routes.ts';

function renderAt(path: string) {
  window.history.replaceState(null, '', path);
  return render(<App />);
}

const h1 = () => screen.getByRole('heading', { level: 1 });
const footerNav = () => screen.getByRole('navigation', { name: 'Institucional' });

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('páginas institucionais', () => {
  it.each([
    ['/privacidade', 'Privacidade', 'Privacidade · Resenha do Grupo'],
    ['/termos', 'Termos de uso', 'Termos de uso · Resenha do Grupo'],
    ['/faq', 'Perguntas frequentes', 'Perguntas frequentes · Resenha do Grupo'],
  ])('%s abre a página certa (sem cair no 404)', (path, title, documentTitle) => {
    renderAt(path);
    expect(h1()).toHaveTextContent(title);
    expect(document.title).toBe(documentTitle);
    expect(screen.queryByText('Essa página saiu do grupo')).not.toBeInTheDocument();
    expect(within(footerNav()).getByRole('link', { name: title })).toHaveAttribute('aria-current', 'page');
  });

  it('privacidade é honesta: processamento local, o que vai no link e cards PNG', () => {
    renderAt('/privacidade');
    expect(
      screen.getByRole('heading', { name: 'A conversa é processada no seu aparelho' }),
    ).toBeInTheDocument();
    const share = screen.getByRole('heading', {
      name: 'O que vai junto quando você compartilha',
    }).parentElement;
    expect(share).toHaveTextContent(/só números/);
    expect(share).toHaveTextContent(/nomes/);
    expect(share).toHaveTextContent(/emojis/);
    expect(share).toHaveTextContent(/texto das mensagens e as palavras mais usadas ficam de fora/);
    expect(share).toHaveTextContent(/imagens PNG/);
    // Sem share target (V1): nenhuma promessa de receber arquivo pelo "Compartilhar" do Android.
    expect(screen.queryByText(/Compartilhar” do Android/)).not.toBeInTheDocument();
  });

  it.each(ROUTE_PATHS)('%s (de src/routes.ts) está registrada no App, sem cair no 404', (path) => {
    renderAt(path);
    expect(screen.queryByText('Essa página saiu do grupo')).not.toBeInTheDocument();
  });

  it('FAQ é honesta sobre o "Compartilhar" do Android', () => {
    renderAt('/faq');
    fireEvent.click(screen.getByText('Dá para mandar direto do WhatsApp, sem baixar o arquivo?'));
    expect(screen.getByText(/^Ainda não\./)).toBeInTheDocument();
  });

  it('FAQ abre e fecha as respostas', () => {
    renderAt('/faq');
    const question = screen.getByText('O que vai no link da resenha?');
    const details = question.closest('details');
    expect(details).not.toHaveAttribute('open');
    fireEvent.click(question);
    expect(details).toHaveAttribute('open');
    expect(within(details as HTMLElement).getByText(/Só números, nomes, emojis/)).toBeInTheDocument();
  });

  it('o rodapé liga as três páginas em todas as rotas e navega sem recarregar', () => {
    renderAt('/');
    const nav = footerNav();
    expect(within(nav).getByRole('link', { name: 'Privacidade' })).toHaveAttribute('href', '/privacidade');
    expect(within(nav).getByRole('link', { name: 'Termos de uso' })).toHaveAttribute('href', '/termos');
    expect(within(nav).getByRole('link', { name: 'Perguntas frequentes' })).toHaveAttribute('href', '/faq');
    fireEvent.click(within(nav).getByRole('link', { name: 'Termos de uso' }));
    expect(window.location.pathname).toBe('/termos');
    expect(h1()).toHaveTextContent('Termos de uso');
    fireEvent.click(within(footerNav()).getByRole('link', { name: 'Privacidade' }));
    expect(h1()).toHaveTextContent('Privacidade');
  });

  it('as páginas antigas continuam no ar e o cabeçalho usa o logo', () => {
    for (const [path, text] of [
      ['/exemplo', 'Churrasco de Domingo'],
      ['/estudio', 'Criar resenha'],
    ] as const) {
      const { unmount } = renderAt(path);
      expect(h1()).toHaveTextContent(text);
      unmount();
    }
    const { container } = renderAt('/');
    expect(container.querySelector('img.brand-logo')).toHaveAttribute('src', '/favicon.svg');
  });
});
