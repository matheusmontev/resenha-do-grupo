# UI

React, sem bibliotecas de UI nem de rotas. Tokens de design em `theme.css` (cores, fontes do sistema,
espaçamentos, movimento, "figurinha": borda grossa + sombra dura). Datas/horas: formate com `format.ts`
(sempre `timeZone: 'UTC'`, ver regra no topo de `src/core/types.ts`).

## Mapa

- `router/` — roteador próprio (History API). `useLocation()`, `navigate()`, `matchRoute()` e `<Link to>`.
  A tabela de rotas fica em `src/App.tsx` (com instruções para `/relatorio`, `/r` e páginas da T9).
  O `#` nunca escolhe rota; links internos de seção não mexem no `#` (em `/r#…` ele guarda o relatório).
- `layout/` — `AppShell` (pular para o conteúdo, cabeçalho, `<main>`, rodapé; foco e rolagem ao trocar de página)
  e `useDocumentTitle`.
- `pages/` — `HomePage`, `StudioPage` (Estúdio ligado ao worker), `ReportPage` (`/relatorio`, relatório real
  em memória), `ExamplePage` (`/exemplo`, `/exemplo/dupla`), `NotFoundPage`. As páginas da T9 (privacidade, termos, FAQ) entram aqui.
- `studio/` — `Studio` (componente controlado), `Dropzone`, `ExportGuide`, `validateFile.ts`.
- `report/` — `ReportView({ report })` e as seções independentes em `report/sections/`
  (cada uma recebe só `{ report }`). Ordem/visibilidade das seções: `visibleSections()` em `report/helpers.ts`.
- `story/` — modo story (T7). `<StoryButton report={…} />` abre o `<StoryViewer report onClose />` em tela cheia
  (portal no `body`, `role="dialog"`): 6 telas montadas por `buildStoryCards(report)` (`cards.ts`, sem DOM).
  `renderCard.ts` gera o PNG 1080 × 1920 (`renderCardPng`) e entrega com `shareOrDownload` (Web Share API com
  `canShare({ files })`, senão download). Movimento: `usePrefersReducedMotion`.
- `charts/` — `ColumnChart` (colunas) e `Heatmap` (7 × 24), SVG próprio com `role="img"` + `aria-label`.
- `processing/` — `useChatProcessor` (cliente do Web Worker: progresso, cancelar, descartar mensagens
  antigas) e `createChatWorker` (o worker real). O hook mora no `App`, acima das rotas (U2, ver abaixo).
- `testing/` — variações dos mocks para testes (sem palavras, grupo de 50 pessoas…) e workers falsos
  (`InlineWorker` roda o pipeline real na mesma thread; `ManualWorker` responde o que o teste mandar).
  Só para testes.

## Processamento e U2

- O `App` guarda o `Report` real num estado (só em memória; nada vai para `localStorage`) e o processador
  (`useChatProcessor`). `/relatorio` mostra o `report`; sem relatório (recarregou, abriu direto) mostra um
  aviso com link para o Estúdio.
- **U2:** sair de `/estudio` durante o processamento não cancela. O worker continua e, ao voltar, o Estúdio
  mostra o progresso atual (ou o erro). Se terminar com a pessoa no Estúdio, vai para `/relatorio`; se ela
  estiver em outra página, fica onde está e o Estúdio mostra "Sua resenha está pronta".
- O worker é encerrado (`terminate`) ao cancelar, ao terminar, ao falhar, ao começar outro arquivo
  (`processor.start` direto também vale) e quando o `App` desmonta. Cada processamento tem um `jobId`;
  mensagens de outro job são descartadas.
- A barra vai até 99% com o progresso do worker; 100% só com o resultado (um `progress` com 100 ou mais é
  resposta fora do contrato e vira `invalid_response` na hora). A legenda segue a etapa real
  (`stage`, `studio/stageLabels.ts`).
- Watchdog: sem a 1ª mensagem em 20 s, ou sem nenhuma mensagem por 180 s, vira erro `worker_timeout`
  (com "Tentar de novo"). Falha do worker antes de responder = `worker_failed`; depois = `worker_interrupted`.
- Mensagens do worker passam por `readWorkerResponse`: de outro job ou sem `jobId` são ignoradas (não contam
  como resposta nem renovam o watchdog); do job atual mas fora do contrato (ex.: `Report` incompleto ou com lista esparsa) viram
  erro imediato `invalid_response`, sem trocar a resenha que já estava aberta.
- Se um arquivo novo falhar, a resenha anterior continua em memória e o Estúdio oferece "Ver a resenha
  anterior". O clique simples nesse link limpa o erro; Ctrl/⌘/Shift/Alt+clique e botão do meio mantêm o
  comportamento nativo (nova aba) e o erro continua na tela.
- Avisos da leitura (`result.warnings`) aparecem no topo do `/relatorio`; ficam fora do `Report`.
- `layout/usePreventFileDrop` (no `App`): soltar um arquivo fora da área de envio não abre o arquivo na aba
  (o que apagaria tudo da memória); a área de envio continua funcionando.
- Testes: `<App createWorker={() => new InlineWorker()} />` (ou `ManualWorker`).

## `Studio`

```tsx
<Studio
  status="idle" | "processing" | "error"
  progress={0..100}
  error="mensagem em pt-BR"      // usado em "error"
  fileName="conversa.txt"         // opcional, mostrado em "processing"
  onFile={(file) => …}            // só chega arquivo .txt/.zip de 1 byte a 1 GB (acima de 100 MB, depois de confirmar)
  onCancel={() => …}              // botão "Cancelar" em "processing"
  onRetry={() => …}               // botão "Tentar de novo" em "error" (volte para "idle")
>
  {/* conteúdo extra opcional abaixo da área de envio */}
</Studio>
```
