import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.tsx';
import { matchRoute, navigate, normalizePath } from './ui/router/router.ts';

function renderAt(path: string) {
  window.history.replaceState(null, '', path);
  return render(<App />);
}

const h1 = () => screen.getByRole('heading', { level: 1 });

beforeEach(() => {
  // jsdom não implementa rolagem.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('roteador', () => {
  it('normalizePath tira a barra final', () => {
    expect(normalizePath('/estudio/')).toBe('/estudio');
    expect(normalizePath('/')).toBe('/');
    expect(normalizePath('')).toBe('/');
  });

  it('matchRoute usa o caminho exato e não cai em propriedades do objeto', () => {
    const routes = { '/': 'home', '/estudio': 'estudio' };
    expect(matchRoute(routes, '/estudio/')).toBe('estudio');
    expect(matchRoute(routes, '/estudio/x')).toBeUndefined();
    expect(matchRoute(routes, 'toString')).toBeUndefined();
  });
});

describe('App', () => {
  it('página inicial: o que é, privacidade, passos, FAQ e chamadas', () => {
    renderAt('/');
    expect(h1()).toHaveTextContent('Sua conversa do WhatsApp vira retrospectiva');
    expect(screen.getByRole('heading', { name: 'A conversa não sai do seu aparelho' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Como funciona' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Perguntas rápidas' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Criar minha resenha' })).toHaveAttribute('href', '/estudio');
    expect(screen.getByRole('link', { name: 'Ver um exemplo' })).toHaveAttribute('href', '/exemplo');
    expect(document.title).toBe('Resenha do Grupo');
  });

  it('navega por link sem recarregar, leva o foco ao conteúdo e volta com o botão voltar', () => {
    renderAt('/');
    fireEvent.click(screen.getByRole('link', { name: 'Ver um exemplo' }));
    expect(window.location.pathname).toBe('/exemplo');
    expect(h1()).toHaveTextContent('Churrasco de Domingo');
    expect(screen.getByText(/pessoas e números inventados/)).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole('main'));
    expect(document.title).toBe('Exemplo de grupo · Resenha do Grupo');

    fireEvent.click(screen.getByRole('link', { name: 'Conversa a dois' }));
    expect(h1()).toHaveTextContent('Larissa');

    // Botão voltar: o navegador troca a URL e dispara popstate.
    act(() => {
      window.history.replaceState(null, '', '/exemplo');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(h1()).toHaveTextContent('Churrasco de Domingo');
  });

  it('clique com Ctrl (nova aba) não é interceptado', () => {
    renderAt('/');
    // O navegador abriria nova aba; no jsdom, impedimos a navegação real depois do handler do roteador.
    const stopNavigation = (event: Event) => event.preventDefault();
    document.addEventListener('click', stopNavigation);
    fireEvent.click(screen.getByRole('link', { name: 'Ver um exemplo' }), { ctrlKey: true });
    document.removeEventListener('click', stopNavigation);
    expect(window.location.pathname).toBe('/');
  });

  it('/exemplo/dupla mostra a conversa a dois', () => {
    renderAt('/exemplo/dupla');
    expect(h1()).toHaveTextContent('Larissa');
    expect(screen.getByRole('heading', { level: 2, name: 'Frente a frente' })).toBeInTheDocument();
  });

  it('/estudio/ (com barra final) abre o Estúdio', () => {
    renderAt('/estudio/');
    expect(h1()).toHaveTextContent('Criar resenha');
    expect(screen.getByRole('group', { name: 'Qual é o seu celular?' })).toBeInTheDocument();
  });

  it('rota desconhecida mostra o 404 com caminho de volta', () => {
    renderAt('/nao-existe');
    expect(h1()).toHaveTextContent('Essa página saiu do grupo');
    fireEvent.click(screen.getByRole('link', { name: 'Voltar para o início' }));
    expect(h1()).toHaveTextContent('Sua conversa do WhatsApp vira retrospectiva');
  });

  it('o # não muda a rota (base para /r#… da Tarefa 8)', () => {
    renderAt('/exemplo#qualquer-coisa');
    expect(h1()).toHaveTextContent('Churrasco de Domingo');
    act(() => navigate('/nao-existe#x'));
    expect(h1()).toHaveTextContent('Essa página saiu do grupo');
  });

  it('Estúdio sem Web Worker no navegador: arquivo válido mostra erro claro, sem travar', () => {
    renderAt('/estudio');
    const file = new File(['12/03/2026 10:00 - Ana: oi'], 'conversa.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText('Escolher o arquivo da conversa'), { target: { files: [file] } });
    expect(screen.getByRole('alert')).toHaveTextContent('O navegador não conseguiu começar a leitura');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(screen.getByLabelText('Escolher o arquivo da conversa')).toBeInTheDocument();
  });
});
