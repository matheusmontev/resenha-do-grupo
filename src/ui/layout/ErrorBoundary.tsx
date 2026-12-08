import { Component, type ErrorInfo, type ReactNode } from 'react';

export interface ErrorBoundaryProps {
  /** O que mostrar no lugar do conteúdo que quebrou. */
  fallback: ReactNode;
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Segura erros de renderização dos filhos e mostra `fallback` em vez de deixar a página em branco.
 * Para recomeçar (ex.: ao trocar de página ou de relatório), troque a `key` do boundary.
 * O erro vai para o console local (nada é enviado para fora: privacidade).
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[Resenha do Grupo] erro ao mostrar esta parte da página', error, info.componentStack);
  }

  override render(): ReactNode {
    return this.state.error ? this.props.fallback : this.props.children;
  }
}
