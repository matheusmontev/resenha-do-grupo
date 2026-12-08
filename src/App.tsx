import { useCallback, useState, type ReactNode } from 'react';
import type { Report } from './core/types.ts';
import { reportDupla, reportGrupo } from './mocks/index.ts';
import { AppShell } from './ui/layout/AppShell.tsx';
import { ErrorBoundary } from './ui/layout/ErrorBoundary.tsx';
import { PageError } from './ui/layout/PageError.tsx';
import { ExamplePage } from './ui/pages/ExamplePage.tsx';
import { HomePage } from './ui/pages/HomePage.tsx';
import { NotFoundPage } from './ui/pages/NotFoundPage.tsx';
import { ReportPage } from './ui/pages/ReportPage.tsx';
import { StudioPage } from './ui/pages/StudioPage.tsx';
import { useChatProcessor, type WorkerFactory } from './ui/processing/useChatProcessor.ts';
import { matchRoute, navigate, normalizePath, useLocation } from './ui/router/router.ts';

/**
 * Tabela de rotas: caminho exato (sem barra final) → página. Qualquer outro caminho mostra o 404.
 * O `#` não entra na escolha da rota.
 *
 * O `Report` real vive SÓ em memória, num estado do `App` (`report`), preenchido pelo processador do
 * Estúdio (`useChatProcessor`, também no `App`, para o processamento continuar entre rotas: U2).
 * Recarregar a página perde o relatório; `/relatorio` então mostra um aviso com link para o Estúdio.
 *
 * Como acrescentar rotas (próximas tarefas):
 * - T7 (story/cards): use o `report` do `App` (passe como prop, como no `ReportPage`).
 * - T8 `/r`: `'/r': () => <SharedReportPage />`; dentro dela, `useLocation().hash` traz o fragmento
 *   (`#…`) para `decodeReport` e o resultado vai para `<ReportView report={…} />` (sem palavras, D1).
 *   O link é gerado a partir do `report` em memória (ex.: botão no `ReportPage`).
 * - T9 `/privacidade`, `/termos`, `/faq`: uma entrada para cada página em `src/ui/pages/`.
 *   Share target: entregue o `File` recebido com `processor.start(file)` e navegue para `/estudio`.
 *   Na Vercel, `vercel.json` precisa reescrever todo caminho para `/index.html`.
 */
function routes(ctx: {
  processor: ReturnType<typeof useChatProcessor>;
  report: Report | null;
}): Record<string, () => ReactNode> {
  return {
    '/': () => <HomePage />,
    '/estudio': () => <StudioPage processor={ctx.processor} report={ctx.report} />,
    '/relatorio': () => <ReportPage report={ctx.report} />,
    '/exemplo': () => <ExamplePage variant="grupo" report={reportGrupo} />,
    '/exemplo/dupla': () => <ExamplePage variant="dupla" report={reportDupla} />,
  };
}

export interface AppProps {
  /** Fábrica do Web Worker do processamento (padrão: o worker real). Os testes injetam um falso. */
  createWorker?: WorkerFactory;
}

export default function App({ createWorker }: AppProps = {}) {
  const { pathname } = useLocation();
  const [report, setReport] = useState<Report | null>(null);
  const onReport = useCallback((next: Report) => {
    setReport(next);
    // Só leva ao relatório quem ainda está no Estúdio; quem saiu encontra o aviso "pronta" ao voltar.
    if (normalizePath(window.location.pathname) === '/estudio') navigate('/relatorio');
  }, []);
  const processor = useChatProcessor({ onReport, createWorker });
  const render = matchRoute(routes({ processor, report }), pathname) ?? (() => <NotFoundPage />);
  // `key` = caminho: trocar de página (até entre /exemplo e /exemplo/dupla) recomeça o estado da página
  // e tira a página da tela de erro. O cabeçalho fica fora do boundary: sempre dá para navegar.
  return (
    <AppShell>
      <ErrorBoundary key={pathname} fallback={<PageError />}>
        {render()}
      </ErrorBoundary>
    </AppShell>
  );
}
