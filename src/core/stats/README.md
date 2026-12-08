# Estatísticas (Tarefa 3)

`computeStats(ParsedChat) → ChatStats` (em `index.ts`), funções puras e determinísticas. Leia hora/dia sempre
com `getUTC*` (aqui a hora e o dia da semana saem de aritmética sobre o timestamp, sem `Date` local).

| Arquivo           | O que faz                                                                      |
| ----------------- | ------------------------------------------------------------------------------ |
| `computeStats.ts` | Passada única pelas mensagens (D3/D4) e montagem do `ChatStats`                |
| `validate.ts`     | Confere a entrada (E3): tipo, horário, autor, texto, dupla com evento de grupo |
| `text.ts`         | Palavras, chaves do ranking, risadas, perguntas, caracteres (code points)      |
| `emoji.ts`        | Sequências de emoji (ZWJ, tons de pele, bandeiras, teclas) e chave canônica    |
| `pair.ts`         | "Bom dia", "boa noite" e palavras carinhosas (só em conversa a dois)           |
| `stopwords.ts`    | Stopwords pt-BR + internetês                                                   |
| `time.ts`         | Dias, meses, maior sequência, dia mais cheio                                   |
| `rank.ts`         | Rankings, desempates, mediana, arredondamento                                  |
| `test-helpers.ts` | Construtores de conversas sintéticas e gerador aleatório com semente (testes)  |
| `test-oracle.ts`  | Oráculo independente e conversas "bagunçadas" (testes)                         |

As definições de cada métrica estão no JSDoc dos arquivos. Valide a saída com `checkChatStats` de
`src/core/invariants.ts` nos testes.
