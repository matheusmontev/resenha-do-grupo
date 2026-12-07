import { Fragment, type ReactNode } from 'react';
import { reportDupla, reportGrupo } from './mocks/index.ts';
import { AppShell } from './ui/layout/AppShell.tsx';
import { ExamplePage } from './ui/pages/ExamplePage.tsx';
import { HomePage } from './ui/pages/HomePage.tsx';
import { NotFoundPage } from './ui/pages/NotFoundPage.tsx';
import { StudioPage } from './ui/pages/StudioPage.tsx';
import { matchRoute, useLocation } from './ui/router/router.ts';

/**
 * Tabela de rotas: caminho exato (sem barra final) → página. Qualquer outro caminho mostra o 404.
 * O `#` não entra na escolha da rota.
 *
 * Como acrescentar rotas (próximas tarefas):
 * - T6 `/relatorio`: guarde o `Report` produzido pelo worker num estado deste componente
 *   (`useState<Report | null>`), passe um `onReport` para o `StudioPage` e registre
 *   `'/relatorio': () => (report ? <ReportView report={report} /> : <redirecionar para /estudio>)`.
 *   O relatório real fica só em memória: recarregar a página volta ao Estúdio.
 * - T8 `/r`: `'/r': () => <SharedReportPage />`; dentro dela, `useLocation().hash` traz o fragmento
 *   (`#…`) para `decodeReport` e o resultado vai para `<ReportView report={…} />` (sem palavras, D1).
 * - T9 `/privacidade`, `/termos`, `/faq`: uma entrada para cada página em `src/ui/pages/`.
 *   Na Vercel, `vercel.json` precisa reescrever todo caminho para `/index.html`.
 */
const ROUTES: Record<string, () => ReactNode> = {
  '/': () => <HomePage />,
  '/estudio': () => <StudioPage />,
  '/exemplo': () => <ExamplePage variant="grupo" report={reportGrupo} />,
  '/exemplo/dupla': () => <ExamplePage variant="dupla" report={reportDupla} />,
};

export default function App() {
  const { pathname } = useLocation();
  const render = matchRoute(ROUTES, pathname) ?? (() => <NotFoundPage />);
  // `key` = caminho: trocar de página (até entre /exemplo e /exemplo/dupla) recomeça o estado da página.
  return (
    <AppShell>
      <Fragment key={pathname}>{render()}</Fragment>
    </AppShell>
  );
}
