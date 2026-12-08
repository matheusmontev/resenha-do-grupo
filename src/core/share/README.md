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
