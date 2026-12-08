import { render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.tsx';
import { MemoryCaches } from '../../pwa/memoryCaches.ts';
import { SHARE_CACHE, SHARE_REDIRECT, storeSharedFile } from '../../pwa/shareTarget.ts';
import { FIXTURES, spyOnNetwork, type NetworkSpy } from '../../worker/test-helpers.ts';
import { InlineWorker } from '../testing/fakeWorkers.ts';

let caches: MemoryCaches;
let network: NetworkSpy;

function installCaches(value: unknown) {
  Object.defineProperty(window, 'caches', { value, configurable: true, writable: true });
}

function renderShared(strict = false) {
  window.history.replaceState(null, '', SHARE_REDIRECT);
  const app = <App createWorker={() => new InlineWorker()} />;
  return render(strict ? <StrictMode>{app}</StrictMode> : app);
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  caches = new MemoryCaches();
  installCaches(caches);
  network = spyOnNetwork();
});

afterEach(() => {
  network.restore();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'caches');
  window.history.replaceState(null, '', '/');
});

describe('share target no Estúdio', () => {
  it.each([false, true])(
    'arquivo compartilhado vira a resenha, sai do cache e da URL (StrictMode: %s)',
    async (strict) => {
      await storeSharedFile(caches, new File([FIXTURES.androidGrupo], 'Conversa do WhatsApp com Grupo.txt'));
      renderShared(strict);
      // A query sai logo: recarregar não tenta ler de novo.
      expect(window.location.search).toBe('');
      await waitFor(() => expect(window.location.pathname).toBe('/relatorio'));
      expect(caches.size(SHARE_CACHE)).toBe(0);
      expect(caches.stores.has(SHARE_CACHE)).toBe(false);
      expect(screen.queryByText('O arquivo compartilhado não chegou')).not.toBeInTheDocument();
      expect(network.calls).toEqual([]);
    },
  );

  it('sem arquivo guardado: avisa que não chegou e mantém o seletor', async () => {
    renderShared();
    expect(
      await screen.findByRole('heading', { name: 'O arquivo compartilhado não chegou' }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/estudio');
    expect(window.location.search).toBe('');
    expect(screen.getByLabelText('Escolher o arquivo da conversa')).toBeInTheDocument();
  });

  it('sem Cache API (navegador sem service worker): avisa sem quebrar', async () => {
    Reflect.deleteProperty(window, 'caches');
    renderShared();
    expect(
      await screen.findByRole('heading', { name: 'O arquivo compartilhado não chegou' }),
    ).toBeInTheDocument();
  });

  it('falha ao ler o cache: avisa e registra o erro', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    installCaches({ open: () => Promise.reject(new Error('cache')), delete: () => Promise.resolve(true) });
    renderShared();
    expect(
      await screen.findByRole('heading', { name: 'O arquivo compartilhado não chegou' }),
    ).toBeInTheDocument();
    expect(error).toHaveBeenCalled();
  });

  it('arquivo vazio passa pela mesma conferência do seletor', async () => {
    await storeSharedFile(caches, new File([], 'vazio.txt'));
    renderShared();
    expect(
      await screen.findByRole('heading', { name: 'Esse arquivo compartilhado não serve' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/"vazio.txt" está vazio/)).toBeInTheDocument();
    expect(caches.stores.has(SHARE_CACHE)).toBe(false);
  });

  it('sem ?compartilhado o Estúdio nem olha o cache', async () => {
    const open = vi.spyOn(caches, 'open');
    window.history.replaceState(null, '', '/estudio');
    render(<App createWorker={() => new InlineWorker()} />);
    expect(screen.getByLabelText('Escolher o arquivo da conversa')).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });
});
