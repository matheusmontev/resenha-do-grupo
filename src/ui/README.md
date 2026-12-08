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
- `pages/` — `HomePage`, `StudioPage` (stub do processamento), `ExamplePage` (`/exemplo`, `/exemplo/dupla`),
  `NotFoundPage`. As páginas da T9 (privacidade, termos, FAQ) entram aqui.
- `studio/` — `Studio` (componente controlado), `Dropzone`, `ExportGuide`, `validateFile.ts`.
- `report/` — `ReportView({ report })` e as seções independentes em `report/sections/`
  (cada uma recebe só `{ report }`). Ordem/visibilidade das seções: `visibleSections()` em `report/helpers.ts`.
- `charts/` — `ColumnChart` (colunas) e `Heatmap` (7 × 24), SVG próprio com `role="img"` + `aria-label`.
- `testing/` — variações dos mocks para testes (sem palavras, grupo de 50 pessoas…). Só para testes.

## `Studio`

```tsx
<Studio
  status="idle" | "processing" | "error"
  progress={0..100}
  error="mensagem em pt-BR"      // usado em "error"
  fileName="conversa.txt"         // opcional, mostrado em "processing"
  onFile={(file) => …}            // só chega arquivo .txt/.zip de 1 byte a 100 MB
  onCancel={() => …}              // botão "Cancelar" em "processing"
  onRetry={() => …}               // botão "Tentar de novo" em "error" (volte para "idle")
>
  {/* conteúdo extra opcional abaixo da área de envio */}
</Studio>
```
