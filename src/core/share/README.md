# Compartilhamento (Tarefas 7 e 8)

Cards PNG 9:16 e link com as estatísticas compactadas no fragmento `#` (deflate-raw + base64url).
O link nunca leva texto de mensagens nem `SystemEvent.raw`; use `ChatStats.schemaVersion` para versionar.

## Cards (Tarefa 7) — `image.ts`

- `StoryCard`: conteúdo de uma tela do story (o mesmo para a tela HTML e o PNG). A UI monta com
  `buildStoryCards(report)` (`src/ui/story/cards.ts`) usando só números, nomes, emojis, título e títulos de
  troféus/arquétipos; nunca `topWords`, destaques de perfil, frases, descrições nem texto de mensagens.
- `drawCard(ctx, card, posição?)`: desenha 1080 × 1920 em qualquer contexto 2D (canvas do documento ou
  `OffscreenCanvas`). Sem DOM. Cores em `CARD_COLORS`/`CARD_TONES` (espelham `theme.css`; teste confere).
- `cardFileName(título, índice, id)`: "resenha-churrasco-de-domingo-1-capa.png".
- `testingContext.ts`: contexto 2D falso que grava as chamadas (só para testes).

## Link (`link.ts`, Tarefa 8)

- `encodeReport(report) → Promise<string>` devolve o fragmento `v1.<base64url(CRC32 + deflate-raw(JSON))>`; o link é
  `/r#<fragmento>`. `decodeReport(hash) → Promise<Report>` aceita com ou sem `#`.
- O JSON é uma **tupla posicional** montada por `project(stats)`: só os campos listados lá vão (D1). Nada de
  `topWords`, texto de mensagem, `SystemEvent.raw`, troféus nem perfis.
- Na volta, `buildReport` (T5) recalcula troféus e perfis com `topWords: []`, e o resultado precisa passar em
  `isReportShape` e `checkReport`.
- Erros: `LinkError` com `code` `empty` · `unsupported_version` · `too_large` · `corrupted` · `invalid`.
- Tamanho medido: grupo sintético de 50 pessoas ≈ 7 mil caracteres (teste em `link.test.ts`).
