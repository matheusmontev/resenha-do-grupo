# Web Worker (Tarefa 6)

Roda `readExport → parseChat → computeStats → buildReport` fora da thread principal, com progresso e
cancelamento. Sem rede e sem `console`: o conteúdo da conversa nunca sai do worker; só o `Report` volta para a UI.

| Arquivo           | O que faz                                                                           |
| ----------------- | ----------------------------------------------------------------------------------- |
| `protocol.ts`     | Tipos das mensagens UI ↔ worker, faixas de progresso, códigos e mensagens de erro   |
| `pipeline.ts`     | `processExport(file, { onProgress })` → `Report`; `toProcessError(erro)`            |
| `handler.ts`      | `handleRequest(pedido, post)`: roda o pipeline e responde (testável em Node)        |
| `worker.ts`       | Ponto de entrada do worker (`self.onmessage` → `handleRequest`)                     |
| `report.ts`       | `buildReport(stats)`: adaptador temporário até a Tarefa 5 (troféus e perfis) entrar |
| `reportShape.ts`  | `isReportShape`: confere a forma completa do `Report` antes de a UI publicá-lo      |
| `test-helpers.ts` | Fixtures, `.zip` sintético e espiões de rede (só testes)                            |

## Protocolo

UI → worker (um worker por arquivo):

```ts
{ type: 'start', jobId: number, file: File }
```

Worker → UI (union discriminada `WorkerResponse`; toda resposta repete o `jobId`):

```ts
{ type: 'progress', jobId, stage: 'reading' | 'parsing' | 'stats' | 'trophies', percent: 0..99 } // inteiro, monotônico
{ type: 'done', jobId, report: Report, warnings?: string[] } // última mensagem do job; é o "100%"
{ type: 'error', jobId, error: { code, message } }          // última mensagem do job; message em pt-BR
```

A UI lê cada mensagem com `readWorkerResponse(mensagem, jobId)`, que confere o contrato inteiro:

- sem `jobId` reconhecível ou de outro job → **ignorada** (não mexe no estado, no watchdog nem em "o worker
  já respondeu");
- do job atual mas fora do contrato (etapa desconhecida, `percent` que não é inteiro de 0 a 99 — inclusive
  100 —, `Report` incompleto segundo `isReportShape`, `warnings` que não é lista de textos, `error` com código
  desconhecido ou mensagem vazia) → **erro imediato** `invalid_response`, antes de mexer no watchdog; nada é
  publicado e a última resenha válida continua;
- toda lista (do `Report` e `warnings`) é conferida índice por índice com `isDenseList`: uma lista esparsa
  (`[a, , b]`, `new Array(24)`) tem o tamanho certo mas posição ausente, `every` pula o buraco e o
  `postMessage` o preserva, então ela é recusada como fora do contrato;
- `warnings` ausente vale `[]`; presente é limpo e limitado (`sanitizeWarnings`).

Faixas de `percent`: leitura 0–15, parser 15–75 (progresso real do `parseChat`), estatísticas 75–92,
relatório 92–99. O 100% só existe com o `done`: a barra nunca chega ao fim antes de o resultado estar na UI.

`warnings` são os avisos da leitura (`ParsedChat.warnings`: linhas ignoradas, arquivo fora de UTF-8, ordem
corrigida). São só contagens e texto fixo do parser, limitados a `MAX_WARNINGS` × `MAX_WARNING_LENGTH`, e
ficam **fora do `Report`**: não vão para o link nem para os cards.

A UI mostra sempre o texto fixo de cada código (`errorMessage(code)`), nunca o texto que veio do worker.

Códigos de erro: os do parser (`empty`, `too_large`, `invalid_zip`, `zip_without_txt`, `unsupported_format`,
`unsupported_language`, `too_few_participants`, com a mensagem de `PARSE_ERROR_MESSAGES`), `invalid_chat`
(o motor de estatísticas recusou a conversa; a mensagem original não vai para a UI porque pode citar a
conversa), `file_unreadable` (o navegador não leu os bytes do arquivo local: `NotReadableError` e afins; a
mensagem pede outra cópia local, não nova exportação), `result_undelivered` (a resenha ficou pronta, mas o
envio do `done` falhou, ex.: `DataCloneError`; a mensagem pede "Tentar de novo" e não culpa o arquivo),
`progress_undelivered` (o envio de um `progress` falhou; também não culpa o arquivo) e
`unexpected` (qualquer outro erro, mensagem genérica,
sem stack). Gerados só pela UI: `worker_failed` (o worker não abriu, antes de qualquer resposta válida),
`invalid_response` (resposta do job atual fora do contrato: inclui progresso que volta para trás ou se repete,
horário fora da faixa do `Date` e conversa a dois sem `pair` ou com mais de 2 pessoas),
`worker_interrupted` (caiu ou a resposta não chegou depois de começar) e `worker_timeout` (watchdog).

Falhas de entrega: pedido fora do formato com `jobId` reconhecível recebe `error` (`unexpected`). Se nem o
`error` puder ser enviado, `handleRequest` rejeita com `DeliveryFailure` (sem o erro original) e o `worker.ts`
lança um erro fixo fora da promessa: a UI recebe `onerror` na hora, sem esperar o watchdog.
Erros do motor de estatísticas: só `Error` simples (recusa da conversa) vira `invalid_chat`; `TypeError`,
`RangeError` etc. viram `unexpected`.

Cliente: `src/ui/processing/useChatProcessor.ts` (watchdog: 20 s até a 1ª mensagem; 180 s sem nenhuma
mensagem depois disso, reiniciado a cada progresso. As estatísticas não mandam progresso: 1 milhão de
mensagens leva ~11 s num computador, por isso o prazo de inatividade é longo).

## Desempenho

`perf.test.ts`: 100 mil mensagens sintéticas (`tests/fixtures/conversa-grande.ts`) pelo pipeline completo
em < 5 s (melhor de 3). Para QA manual, `npm run gerar:fixture-grande` grava
`tests/fixtures/conversa-grande.local.txt` (ignorado pelo git). O script grava em modo exclusivo: se o
arquivo já existir, sai com erro e não altera nada.
