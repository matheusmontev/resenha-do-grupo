import { useEffect } from 'react';

const APP_NAME = 'Resenha do Grupo';

/** Título da aba: "Página · Resenha do Grupo" (ou só o nome do app). */
export function useDocumentTitle(title?: string): void {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
}
