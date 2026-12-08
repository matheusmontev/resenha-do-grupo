# Compartilhamento (Tarefas 7 e 8)

Cards PNG 9:16 e link com as estatísticas compactadas no fragmento `#` (deflate-raw + base64url).
O link nunca leva texto de mensagens nem `SystemEvent.raw`; use `ChatStats.schemaVersion` para versionar.

## Link (`link.ts`, Tarefa 8)

- `encodeReport(report) → Promise<string>` devolve o fragmento `v1.<base64url(CRC32 + deflate-raw(JSON))>`; o link é
  `/r#<fragmento>`. `decodeReport(hash) → Promise<Report>` aceita com ou sem `#`.
- O JSON é uma **tupla posicional** montada por `project(stats)`: só os campos listados lá vão (D1). Nada de
  `topWords`, texto de mensagem, `SystemEvent.raw`, troféus nem perfis.
- Na volta, `buildReport` (T5) recalcula troféus e perfis com `topWords: []`, e o resultado precisa passar em
  `isReportShape` e `checkReport`.
- Erros: `LinkError` com `code` `empty` · `unsupported_version` · `too_large` · `corrupted` · `invalid`.
- Tamanho medido: grupo sintético de 50 pessoas ≈ 7 mil caracteres (teste em `link.test.ts`).
