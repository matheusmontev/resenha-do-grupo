/**
 * Roteador próprio (History API), sem dependências.
 *
 * - `useLocation()` devolve `{ pathname, search, hash }` e re-renderiza ao navegar
 *   (`navigate`, botões voltar/avançar e mudanças de `#`).
 * - `navigate('/estudio')` empilha no histórico; `{ replace: true }` substitui.
 * - `matchRoute(routes, pathname)` escolhe a rota pelo caminho normalizado (sem barra final).
 *   O `#` NUNCA participa da escolha da rota: a Tarefa 8 guarda o relatório compactado no fragmento
 *   de `/r#…` e lê com `useLocation().hash`.
 *
 * A tabela de rotas fica em `src/App.tsx`. Para acrescentar uma rota, inclua uma entrada lá
 * (ver o comentário da tabela). Em produção, a Vercel precisa reescrever qualquer caminho para
 * `index.html` (`vercel.json`, Tarefa 9).
 */
import { useMemo, useSyncExternalStore } from 'react';

/** Evento disparado por `navigate` (o `pushState` não dispara `popstate`). */
const NAVIGATE_EVENT = 'resenha:navigate';

export interface AppLocation {
  /** Caminho normalizado, sem barra final (exceto `/`). */
  pathname: string;
  /** Query string com `?` (ou vazio). */
  search: string;
  /** Fragmento com `#` (ou vazio). Nunca é enviado ao servidor. */
  hash: string;
}

/** `/exemplo/` → `/exemplo`; vazio → `/`. */
export function normalizePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener('hashchange', onChange);
  window.addEventListener(NAVIGATE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener('hashchange', onChange);
    window.removeEventListener(NAVIGATE_EVENT, onChange);
  };
}

function getSnapshot(): string {
  return window.location.href;
}

/** Localização atual; re-renderiza a cada navegação. */
export function useLocation(): AppLocation {
  const href = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return useMemo(() => {
    const url = new URL(href);
    return { pathname: normalizePath(url.pathname), search: url.search, hash: url.hash };
  }, [href]);
}

/** Navega dentro do app sem recarregar a página. */
export function navigate(to: string, options: { replace?: boolean } = {}): void {
  if (options.replace) window.history.replaceState(null, '', to);
  else window.history.pushState(null, '', to);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

/** `true` se o link deve ser tratado pelo roteador (mesma origem, clique simples). */
export function isInternalClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
}): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/** Escolhe a rota pelo caminho exato (já normalizado). `undefined` = 404. */
export function matchRoute<T>(routes: Readonly<Record<string, T>>, pathname: string): T | undefined {
  const path = normalizePath(pathname);
  return Object.hasOwn(routes, path) ? routes[path] : undefined;
}
