import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Report } from './core/types.ts';
import { reportDupla, reportGrupo } from './mocks/index.ts';
import { AppShell } from './ui/layout/AppShell.tsx';
import { ErrorBoundary } from './ui/layout/ErrorBoundary.tsx';
import { PageError } from './ui/layout/PageError.tsx';
import { ExamplePage } from './ui/pages/ExamplePage.tsx';
import { FaqPage } from './ui/pages/FaqPage.tsx';
import { HomePage } from './ui/pages/HomePage.tsx';
import { NotFoundPage } from './ui/pages/NotFoundPage.tsx';
import { PrivacyPage } from './ui/pages/PrivacyPage.tsx';
import { ReportPage } from './ui/pages/ReportPage.tsx';
import { StudioPage } from './ui/pages/StudioPage.tsx';
import { TermsPage } from './ui/pages/TermsPage.tsx';
import { SharedReportPage } from './ui/shared-report/SharedReportPage.tsx';
import { setUpdateBusy } from './ui/layout/serviceWorkerUpdates.ts';
import { usePreventFileDrop } from './ui/layout/usePreventFileDrop.ts';
import {
  useChatProcessor,
  type ProcessorResult,
  type WorkerFactory,
} from './ui/processing/useChatProcessor.ts';
import type { RoutePath } from './routes.ts';
import { matchRoute, navigate, normalizePath, useLocation } from './ui/router/router.ts';

/**
 * Tabela de rotas: caminho exato (sem barra final) → página. Qualquer outro caminho mostra o 404.
 * O `#` não entra na escolha da rota.
 *
 * O `Report` real vive SÓ em memória, num estado do `App` (`result.report`), preenchido pelo processador do
 * Estúdio (`useChatProcessor`, também no `App`, para o processamento continuar entre rotas: U2). Os avisos da
 * leitura (`result.warnings`) ficam ao lado, fora do `Report`: aparecem no `/relatorio`, nunca no link.
 * Recarregar a página perde o relatório; `/relatorio` então mostra um aviso com link para o Estúdio.
 *
 * Como acrescentar rotas (próximas tarefas):
 * - T7 (story/cards): use o `report` do `App` (passe como prop, como no `ReportPage`).
 * - `/r#…` (T8): `SharedReportPage` recebe o `#` e o entrega a `decodeReport` (sem palavras, D1). O link é
 *   gerado a partir do `report` em memória pelo botão "Copiar link" do `ReportPage` (`ShareLink`).
 * - T9 `/privacidade`, `/termos`, `/faq`: uma entrada para cada página em `src/ui/pages/`.
 * - Os caminhos vêm de `src/routes.ts` (fonte única, também usada pelo teste do `vercel.json`): uma rota nova
 *   entra lá primeiro; o tipo `RoutePath` faz o TypeScript recusar esta tabela se faltar ou sobrar caminho.
 */
function routes(ctx: {
  processor: ReturnType<typeof useChatProcessor>;
  report: Report | null;
  warnings: readonly string[];
  hash: string;
}): Record<RoutePath, () => ReactNode> {
  return {
    '/': () => <HomePage />,
    '/estudio': () => <StudioPage processor={ctx.processor} report={ctx.report} />,
    '/relatorio': () => <ReportPage report={ctx.report} warnings={ctx.warnings} />,
    '/exemplo': () => <ExamplePage variant="grupo" report={reportGrupo} />,
    '/exemplo/dupla': () => <ExamplePage variant="dupla" report={reportDupla} />,
    '/privacidade': () => <PrivacyPage />,
    '/termos': () => <TermsPage />,
    '/faq': () => <FaqPage />,
    // Resenha recebida por link: o relatório vem do `#` (nunca vai ao servidor), sem processar arquivo.
    '/r': () => <SharedReportPage hash={ctx.hash} />,
  };
}

export interface AppProps {
  /** Fábrica do Web Worker do processamento (padrão: o worker real). Os testes injetam um falso. */
  createWorker?: WorkerFactory;
}

export default function App({ createWorker }: AppProps = {}) {
  const { pathname, hash } = useLocation();
  const [result, setResult] = useState<ProcessorResult | null>(null);
  const onResult = useCallback((next: ProcessorResult) => {
    setResult(next);
    // Só leva ao relatório quem ainda está no Estúdio; quem saiu encontra o aviso "pronta" ao voltar.
    if (normalizePath(window.location.pathname) === '/estudio') navigate('/relatorio');
  }, []);
  const processor = useChatProcessor({ onResult, createWorker });
  // Soltar um arquivo fora da área de envio abriria o arquivo na aba e perderia tudo o que está em memória.
  usePreventFileDrop();
  const report = result?.report ?? null;
  const warnings = result?.warnings ?? [];
  // Versão nova do site: só recarrega sozinha quando a aba não tem resenha em memória nem leitura em andamento.
  const busy = processor.state.status === 'processing' || report !== null;
  useEffect(() => setUpdateBusy(busy), [busy]);
  // Pela mesma razão, no celular "puxar para atualizar" não pode apagar a resenha (ver `theme.css`).
  useEffect(() => {
    document.documentElement.classList.toggle('keeps-memory', busy);
    return () => document.documentElement.classList.remove('keeps-memory');
  }, [busy]);
  const render =
    matchRoute(routes({ processor, report, warnings, hash }), pathname) ?? (() => <NotFoundPage />);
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
