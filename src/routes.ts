/**
 * Fonte única dos caminhos do app. `src/App.tsx` monta a tabela de rotas com o tipo `RoutePath` (o TypeScript
 * recusa rota a mais ou a menos lá), e `tests/pwa.test.ts` confere que o `vercel.json` reescreve exatamente
 * estes caminhos (menos `/`, que a Vercel já serve como `index.html`).
 *
 * Rota nova: acrescente aqui, em `App.tsx` e no `vercel.json`. O typecheck e o teste apontam o que faltar.
 */
export const ROUTE_PATHS = [
  '/',
  '/estudio',
  '/relatorio',
  '/exemplo',
  '/exemplo/dupla',
  '/r',
  '/privacidade',
  '/termos',
  '/faq',
] as const;

export type RoutePath = (typeof ROUTE_PATHS)[number];
