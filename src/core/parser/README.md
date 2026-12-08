# Parser (Tarefa 2)

API pública em `index.ts` (usada pelo Web Worker na Tarefa 6):

- `readExport(file)` → `Promise<{ text, sourceName }>`: lê `.txt` (UTF-8 sem BOM; UTF-16 se houver BOM de
  UTF-16) ou `.zip` (reconhecido pela assinatura `PK`, não pela extensão). No zip escolhe `_chat.txt` (iPhone),
  depois `Conversa do WhatsApp…`/`WhatsApp Chat…` (Android), depois o maior `.txt`; ignora `__MACOSX/` e `._*`.
- `parseChat(text, { sourceName?, onProgress? })` → `ParsedChat`: síncrono, puro, determinístico.
  `onProgress` recebe 0, valores crescentes e 1 (no máximo ~102 chamadas).
- `ParseError` com `code` (`empty`, `invalid_zip`, `zip_without_txt`, `unsupported_format`,
  `unsupported_language`, `too_few_participants`) e `message` em pt-BR (`PARSE_ERROR_MESSAGES`).

Módulos:

| Arquivo      | O que faz                                                                    |
| ------------ | ---------------------------------------------------------------------------- |
| `header.ts`  | Data/hora no começo da linha (Android `dd/mm/aaaa hh:mm - `, iPhone `[…] `). |
| `content.ts` | Tipo da mensagem (mídia, apagada, enquete…), marcador de edição, inglês.     |
| `system.ts`  | Linhas de sistema pt-BR → `SystemEventKind`, `actor`, `target`.              |
| `text.ts`    | Caracteres invisíveis (U+200E, U+202A–E, U+2066–9, U+FEFF) e espaços duros.  |
| `title.ts`   | Título pelo nome do arquivo exportado.                                       |
| `parse.ts`   | Junta tudo: linhas → mensagens/eventos, regras D2, erros e avisos.           |
| `read.ts`    | Leitura do arquivo (`.txt`/`.zip`).                                          |

Lembre: `ts` = horário de parede codificado como UTC (`Date.UTC(...)`). Testes só com conversas sintéticas em
`tests/fixtures/`. Ao escrever regex aqui, evite quantificadores aninhados (backtracking catastrófico) e rode
`src/core/parser/perf.test.ts` (100 mil mensagens < 1 s).
