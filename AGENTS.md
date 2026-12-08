# Regras deste projeto (Claude Code + Codex)

## Visão geral

**Resenha do Grupo**: app web que lê o arquivo exportado de uma conversa do WhatsApp (`.txt` ou `.zip`,
sem mídia) e gera uma retrospectiva divertida (pódio, gráficos, troféus, perfil por pessoa), para grupos e
conversas a dois.

- **Tudo roda no navegador.** A conversa nunca sai do aparelho: sem servidor, sem banco, sem login.
- Compartilhamento por cards PNG e por link com as estatísticas compactadas no fragmento `#` da URL.
- Hospedagem estática na Vercel.
- Stack: Vite + React 19 + TypeScript (strict, `noUncheckedIndexedAccess`), Vitest + Testing Library (jsdom),
  ESLint (flat config, typescript-eslint, react-hooks), Prettier.
- Plano da V1: `planos/2026-12-07-resenha-v1.md` (mantido só pelo orquestrador; não edite em PRs de tarefa).

## Comandos

- Pré-requisitos: Node `^22.22.2 || ^24.15.0 || >=26.0.0` (o mínimo exigido por jsdom, vitest, vite e eslint;
  o CI usa a LTS atual) e npm 10+. TypeScript fica em `~6.0.3`: o typescript-eslint 8.x não aceita TS ≥ 6.1.
- Instalar: `npm ci` (ou `npm install` ao mudar dependências)
- Rodar: `npm run dev` (Vite) · pré-visualizar o build: `npm run preview`
- Testes: `npm test` (uma vez; roda o projeto `core` e depois o `ui`, e **falha se algum dos dois tiver 0 testes**)
  · `npm run test:core` / `npm run test:ui` · `npm run test:watch`
  - Um arquivo só: `npx vitest run src/core/invariants.test.ts`
  - Um teste pelo nome: `npx vitest run src/core/invariants.test.ts -t "silêncio de 0 h"`
- Lint: `npm run lint` (zero avisos) · Formatar: `npm run format` (`npm run format:check` só confere;
  `CLAUDE.md` e `planos/` ficam fora do Prettier)
- Typecheck: `npm run typecheck`
- Build: `npm run build`
- O CI (`.github/workflows/ci.yml`) roda `npm ci`, lint, format:check, typecheck, test e build em todo push e PR.
  Antes de abrir PR, rode os cinco localmente.

## Estrutura

- `src/core/types.ts` — **contrato de tipos** (`Message`, `ParsedChat`, `ChatStats`, `PersonStats`, `Trophy`,
  `Profile`, `Report`). É compartilhado por parser, estatísticas, troféus, link e UI: mudanças precisam ser
  justificadas no PR.
- `src/core/invariants.ts` — `checkChatStats` / `checkReport`: verificam a coerência interna (somas, tamanhos,
  contagens inteiras ≥ 0, valores finitos, regras D2–D4, troféus × perfis). Use nos testes do motor.
  Testes em `src/core/invariants.test.ts` (inclui um mini-gerador `fromMessages` para casos de borda).
- `src/core/parser/` — leitura do `.txt`/`.zip` e parser (Tarefa 2).
- `src/core/stats/` — motor de estatísticas, funções puras (Tarefa 3).
- `src/core/trophies/` — troféus, perfis e frases (Tarefa 5).
- `src/core/share/` — cards PNG e link no `#` (Tarefas 7 e 8).
- `src/worker/` — Web Worker do processamento (Tarefa 6).
- `src/sw.ts` + `src/pwa/` — service worker da PWA (`vite-plugin-pwa`, `injectManifest`) e manifest (sem DOM,
  como o núcleo). **Sem share target** na V1: ver o comentário em `src/pwa/manifest.ts`. Identidade visual em
  `public/`, gerada por `npm run gerar:identidade`.
- `src/routes.ts` — fonte única dos caminhos (`ROUTE_PATHS`): `App.tsx` é tipado por ela e `tests/pwa.test.ts`
  confere os rewrites do `vercel.json` (cabeçalhos de segurança/CSP também ficam lá). Rota nova: os três.
- `src/ui/` — componentes React; tokens de design em `src/ui/theme.css`.
- `src/mocks/` — relatórios de exemplo fictícios (`reportGrupo`, `reportDupla`) para a UI antes do motor real.
- `tests/fixtures/` — conversas **sintéticas** para testes. `tests/setup-ui.ts` — setup dos testes de UI.
- Testes ficam ao lado do código (`*.test.ts` roda no projeto `core` do Vitest, em Node, sem DOM;
  `*.test.tsx` roda no projeto `ui`, em jsdom).

## Convenções

- Textos da interface e documentação em **português do Brasil**; código, nomes e commits podem ser em inglês.
- **Timestamps:** todo `ts` é o horário de parede da exportação codificado como UTC
  (`Date.UTC(ano, mes - 1, dia, hora, min, seg)`). Leia sempre com `getUTC*` e formate com `timeZone: 'UTC'`.
  Nunca use `getHours()`/`getDay()` locais: o resultado não pode depender do fuso do navegador nem do CI.
- Código do núcleo (`src/core`), do worker (`src/worker`) e os mocks (`src/mocks`) são puros e **sem DOM**
  (rodam no Web Worker e nos testes em Node). Isso é garantido por `tsconfig.core.json`
  (`lib: ES2023 + WebWorker`) e pelo ESLint (`no-restricted-globals` para `window`, `document`, `localStorage`…).
  A UI usa `tsconfig.app.json` (com DOM). `npm run typecheck` (`tsc -b`) cobre os três tsconfigs.
- Regras de contrato D1–D4 (link sem palavras, mínimo de 2 pessoas, o que é "resposta", silêncio de 0 h):
  ver o topo de `src/core/types.ts`.
- Imports relativos com extensão (`./types.ts`); imports só de tipo com `import type`.
- Sem fontes, scripts ou imagens de CDN: tudo é servido pelo próprio site.
- Branches de tarefa: `feat/resenha-v1-t<n>-<nome>`, com PR para `feat/resenha-v1` (nunca direto para `main`).
  A descrição do PR traz "Notas de passagem" para as próximas tarefas.

## Cuidados

- **Nunca commite conversa real**, nem anonimizada. Testes usam só conversas sintéticas.
  Para QA local, guarde conversas reais em `/conversas-reais/` ou em `*.local.txt` (ignorados pelo git).
- **Privacidade:** nenhuma requisição de rede pode levar conteúdo da conversa. Nada de analytics com dados da
  conversa. O link compartilhável leva só números, nomes, emojis e título, nunca texto de mensagens nem
  palavras (`topWords`) nem `SystemEvent.raw` (D1: projeção com lista explícita de campos permitidos).
- **Textos e visual originais:** nunca copie marca, textos, frases ou visual do ZapRecap (ou de qualquer outro
  site/app parecido).
- Não commite segredos (`.env`, credenciais).
