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

- Instalar: `npm ci` (ou `npm install` ao mudar dependências)
- Rodar: `npm run dev` (Vite) · pré-visualizar o build: `npm run preview`
- Testes: `npm test` (uma vez) · `npm run test:watch`
- Lint: `npm run lint` (zero avisos) · Formatar: `npm run format` (`npm run format:check` só confere)
- Typecheck: `npm run typecheck`
- Build: `npm run build`
- O CI (`.github/workflows/ci.yml`) roda `npm ci`, lint, typecheck, test e build em todo push e PR.
  Antes de abrir PR, rode os quatro localmente.

## Estrutura

- `src/core/types.ts` — **contrato de tipos** (`Message`, `ParsedChat`, `ChatStats`, `PersonStats`, `Trophy`,
  `Profile`, `Report`). É compartilhado por parser, estatísticas, troféus, link e UI: mudanças precisam ser
  justificadas no PR.
- `src/core/invariants.ts` — `checkChatStats` / `checkReport`: verificam a coerência interna (somas, tamanhos,
  troféus × perfis). Use nos testes do motor.
- `src/core/parser/` — leitura do `.txt`/`.zip` e parser (Tarefa 2).
- `src/core/stats/` — motor de estatísticas, funções puras (Tarefa 3).
- `src/core/trophies/` — troféus, perfis e frases (Tarefa 5).
- `src/core/share/` — cards PNG e link no `#` (Tarefas 7 e 8).
- `src/worker/` — Web Worker do processamento (Tarefa 6).
- `src/ui/` — componentes React; tokens de design em `src/ui/theme.css`.
- `src/mocks/` — relatórios de exemplo fictícios (`reportGrupo`, `reportDupla`) para a UI antes do motor real.
- `tests/fixtures/` — conversas **sintéticas** para testes. `tests/setup-ui.ts` — setup dos testes de UI.
- Testes ficam ao lado do código (`*.test.ts` roda em Node, sem DOM; `*.test.tsx` roda em jsdom).

## Convenções

- Textos da interface e documentação em **português do Brasil**; código, nomes e commits podem ser em inglês.
- **Timestamps:** todo `ts` é o horário de parede da exportação codificado como UTC
  (`Date.UTC(ano, mes - 1, dia, hora, min, seg)`). Leia sempre com `getUTC*` e formate com `timeZone: 'UTC'`.
  Nunca use `getHours()`/`getDay()` locais: o resultado não pode depender do fuso do navegador nem do CI.
- Código do núcleo (`src/core`) é puro e sem DOM (roda no Web Worker e nos testes em Node).
- Imports relativos com extensão (`./types.ts`); imports só de tipo com `import type`.
- Sem fontes, scripts ou imagens de CDN: tudo é servido pelo próprio site.
- Branches de tarefa: `feat/resenha-v1-t<n>-<nome>`, com PR para `feat/resenha-v1` (nunca direto para `main`).
  A descrição do PR traz "Notas de passagem" para as próximas tarefas.

## Cuidados

- **Nunca commite conversa real**, nem anonimizada. Testes usam só conversas sintéticas.
  Para QA local, guarde conversas reais em `/conversas-reais/` ou em `*.local.txt` (ignorados pelo git).
- **Privacidade:** nenhuma requisição de rede pode levar conteúdo da conversa. Nada de analytics com dados da
  conversa. O link compartilhável leva só números e nomes, nunca texto de mensagens.
- **Textos e visual originais:** nunca copie marca, textos, frases ou visual do ZapRecap (ou de qualquer outro
  site/app parecido).
- Não commite segredos (`.env`, credenciais).
