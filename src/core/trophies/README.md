# Troféus e perfis (Tarefa 5)

Código puro, sem DOM (roda no Web Worker e nos testes em Node). API pública em `index.ts`:

- `computeTrophies(stats: ChatStats): Trophy[]` — troféus concedidos, na ordem do catálogo.
- `computeProfiles(stats: ChatStats, trophies: Trophy[]): Profile[]` — um perfil por pessoa, na ordem de
  `stats.people`.
- `buildReport(stats: ChatStats): Report` — junta os dois (`report.stats` é o mesmo objeto recebido).
- `TROPHIES`, `ARCHETYPES`, `FAVORITE_WORD_LABEL`, `MAX_SHARED_WINNERS`, `compareCanonical`.

Tudo é determinístico: a mesma entrada gera sempre a mesma saída (nada de `Math.random` nem de relógio).
Valide com `checkReport` de `src/core/invariants.ts`.

## Arquivos

| Arquivo           | O que tem                                                                      |
| ----------------- | ------------------------------------------------------------------------------ |
| `catalog.ts`      | Troféus: regra, mínimo, rótulo e 3 frases por troféu                           |
| `trophies.ts`     | `computeTrophies` e as regras gerais de concessão                              |
| `archetypes.ts`   | Arquétipos e a distribuição (um por pessoa)                                    |
| `profiles.ts`     | `computeProfiles` e os destaques                                               |
| `report.ts`       | `buildReport`                                                                  |
| `rank.ts`         | Ordem canônica e desempate                                                     |
| `context.ts`      | Somas e dados pré-calculados (sem palavras)                                    |
| `format.ts`       | Formatação pt-BR com `Intl` (datas com `timeZone: 'UTC'`)                      |
| `test-helpers.ts` | **Só testes:** mini-motor que gera `ChatStats` coerentes a partir de mensagens |
| `e2e.test.ts`     | Ponta a ponta: `ParsedChat` → `computeStats` → `buildReport` → `checkReport`   |

## Regras gerais dos troféus

1. Troféu de `grupo` não sai em conversa a dois; troféu de `dupla` não sai em grupo.
2. Só concorre quem tem valor finito e ≥ 0 (`signed` libera negativos só para datas antes de 1970).
   `metric` devolve `null` para quem não se aplica, por exemplo quem tem menos de 20 mensagens **de texto** nas
   médias de palavras.
3. Precisa de pelo menos 2 pessoas concorrendo.
4. O valor vencedor precisa passar no mínimo do troféu. Exemplo: todo mundo com 0 áudios (ou o líder com 1)
   não gera "Podcast Não Autorizado".
5. Se **todo mundo** que concorre empatou, ninguém se destacou e o troféu fica de fora.
6. Se o empate tiver mais de `MAX_SHARED_WINNERS` (5) pessoas, o troféu também fica de fora.
7. `value` é o valor que decidiu (sempre finito); `valueLabel` é ele formatado em pt-BR.
8. **Dados completos (decisão T1):** troféu só com dado completo. Nada usa `topEmojis` (é só o top 5 de cada
   pessoa), e o "Ímã de Respostas" só sai com `replyPairs.length < 20` (lista não cortada no top 20). Quem
   tem algum par com contagem inválida fica fora do Ímã (a soma dele estaria incompleta).
9. **Entrada fora do contrato (decisão T2):** campo não finito ou negativo tira **só aquela pessoa** daquela
   métrica (`valid`; `-0` vira `0`). Também são inválidos:
   - contagem de no máximo uma por mensagem (áudios, figurinhas + GIFs, fotos + vídeos, risadas, perguntas,
     madrugada, manhã, inícios, apagadas, editadas, `pair.*`) **maior que `messages`** (`perMessage`);
   - mensagens de texto negativas (mídias + apagadas > `messages`: `textMessages` dá `NaN`, não 0), e
     palavras com 0 textos (`validWords`);
   - `byWeekday` sem exatamente 7 dias válidos, ou fim de semana acima de 100%.

   As somas da conversa (`context.ts`) só usam quem tem contagem **e** base válidas, datas passam por
   `isValidDate` (`|ts| ≤ 8,64e15`) e `buildReport` nunca lança nem escreve `NaN`/`Infinity`/`undefined`.

## Desempate

Empate = mesmo valor exato. O vencedor é o primeiro na **ordem canônica** e os demais empatados vão para
`coWinners`, na mesma ordem:

1. mais mensagens primeiro (`messages` desc; `messages` inválido vai para o fim);
2. nome em ordem alfabética pt-BR (`localeCompare(…, 'pt-BR')`);
3. por fim, unidades de código do nome (separa nomes que o `localeCompare` considera iguais, como "José" em
   NFC e em NFD: o NFD, "e" + U+0301, vem antes).

A ordem não depende da posição em `stats.people`: embaralhar `people` não muda troféus nem arquétipos.

## Troféus

| id                | Título                 | Regra (vence…)                                                | Mínimo                     | Onde  |
| ----------------- | ---------------------- | ------------------------------------------------------------- | -------------------------- | ----- |
| `tagarela`        | Tagarela Oficial       | mais mensagens                                                | 1                          | ambos |
| `fantasma`        | Aparição Rara          | menos mensagens                                               | 3+ pessoas; ≤ 1/3 da média | grupo |
| `locutor`         | Podcast Não Autorizado | mais áudios                                                   | 3                          | ambos |
| `figurinha`       | Álbum Completo         | mais figurinhas                                               | 3                          | ambos |
| `paparazzi`       | Paparazzi Oficial      | mais fotos + vídeos                                           | 3                          | ambos |
| `gif`             | Acervo de GIFs         | mais GIFs                                                     | 3                          | ambos |
| `risada`          | Risada Fácil           | maior `laughRate` (≥ 20 msgs e ≥ 5 risadas)                   | 5%                         | ambos |
| `coruja`          | Turno da Madrugada     | mais mensagens entre 0h e 4h59                                | 3                          | ambos |
| `galo`            | Turno da Manhã         | mais mensagens entre 5h e 8h59                                | 3                          | ambos |
| `puxa-assunto`    | Fim do Silêncio        | mais `conversationStarts`                                     | 2                          | ambos |
| `relampago`       | Resposta Relâmpago     | menor `medianReplyMinutes` (≥ 5 msgs; `null` fora)            | ≤ 30 min                   | ambos |
| `sem-pressa`      | Sem Pressa Nenhuma     | maior `medianReplyMinutes` (≥ 5 msgs; `null` fora)            | ≥ 15 min                   | ambos |
| `apagador`        | Arquivo Secreto        | mais mensagens apagadas                                       | 2                          | ambos |
| `editor`          | Revisão Final          | mais mensagens editadas                                       | 2                          | ambos |
| `curioso`         | Interrogatório Aberto  | mais perguntas                                                | 5                          | ambos |
| `textao`          | Mensagem com Capítulos | maior mensagem (palavras)                                     | 50 palavras                | ambos |
| `monologo`        | Palestra Sem Intervalo | maior sequência de mensagens seguidas                         | 8                          | ambos |
| `maratona`        | Presença Garantida     | maior sequência de dias seguidos                              | 5 dias                     | ambos |
| `emoji`           | Chuva de Emojis        | mais emojis                                                   | 10                         | ambos |
| `prosa`           | Prosa Longa            | maior média de palavras por mensagem de texto (≥ 20 textos)   | 8                          | ambos |
| `direto-ao-ponto` | Modo Telegrama         | menor média de palavras por texto (≥ 20 textos; média 0 vale) | ≤ 4                        | grupo |
| `abre-alas`       | Abre-Alas              | primeira mensagem mais antiga (`firstMessageAt` válido)       | —                          | grupo |
| `ima`             | Ímã de Respostas       | mais respostas recebidas (só com `replyPairs` completa)       | 5                          | grupo |
| `fim-de-semana`   | Alma do Fim de Semana  | maior % de mensagens no sábado + domingo (≥ 20 msgs)          | 40%                        | ambos |
| `carinho`         | Coração Mole           | mais `pair.loveWords`                                         | 3                          | dupla |
| `bom-dia`         | Bom Dia de Plantão     | mais `pair.goodMorning`                                       | 3                          | dupla |
| `boa-noite`       | Encerra o Expediente   | mais `pair.goodNight`                                         | 3                          | dupla |

Grupo: até 24 troféus. Dupla: até 24 (21 "ambos" + 3 de dupla). Os ids ficam estáveis mesmo quando o título
muda (o link usa os ids).

## Frases

Cada troféu tem 3 frases escritas à mão, da mais leve (nível 0) para a mais intensa (nível 2). O nível sai dos
números: faixas de valor (ex.: áudios < 20 / < 100 / ≥ 100) ou proporção sobre o total relativa à média
(tagarela, Fim do Silêncio, Ímã). A proporção usa só os **concorrentes válidos** da disputa (`ContenderPool`):
quem ficou de fora por dado inválido não conta como 0 e não muda a frase. As frases só interpolam números formatados e expressões fixas ("o grupo" / "a conversa").

Textos (decisão T5): servem para qualquer pessoa (sem gênero marcado) e para grupo e dupla. Singular e plural
seguem o número **exibido** (`plural`/`pluralDecimal`): "1 palavra por mensagem" vale também para 1,04.
Originalidade (decisão T6): nenhum título igual ou parecido com os de outros sites/apps de retrospectiva
(conferido em `ciclo2.test.ts`).

## Arquétipos

Cada arquétipo pontuado mede quanto a pessoa foge da média da conversa (taxa dela ÷ taxa da conversa), com um
mínimo absoluto e um mínimo relativo. A razão é calculada em cruz e comparada na precisão original:
`meetsMin` aceita só a tolerância relativa de 1e-9, para 0,6 ÷ 0,4 (1,4999999999999998) contar como 1,5
(decisão T3) sem que 1,4999998 passe. A ordenação usa a pontuação sem arredondar. A mediana de resposta da
conversa (`ligeiro`) é calculada uma vez por relatório (`ctx.replyMedian`, com ≥ 2 medianas válidas).

| id            | Título                      | Pontuação                                                    | Mínimo          |
| ------------- | --------------------------- | ------------------------------------------------------------ | --------------- |
| `coracao`     | Coração Mole (só dupla)     | taxa de `pair.loveWords` (ganha empates: 1º da lista, T4)    | 3; 1,5×         |
| `motor`       | Motor da Resenha            | parte das mensagens × nº de pessoas                          | 1,5             |
| `microfone`   | Microfone Aberto            | taxa de áudios                                               | 5 áudios; 1,5×  |
| `figurinhas`  | Curadoria de Figurinhas     | taxa de figurinhas + GIFs                                    | 5; 1,5×         |
| `paparazzi`   | Paparazzi do Rolê           | taxa de fotos + vídeos                                       | 5; 1,5×         |
| `filosofia`   | Mente Filosófica            | palavras por mensagem de texto                               | 10 textos; 1,4× |
| `coruja`      | Alma Noturna                | taxa de mensagens 0h–4h59                                    | 5; 1,5×         |
| `despertador` | Despertador Humano          | taxa de mensagens 5h–8h59                                    | 5; 1,5×         |
| `plateia`     | Plateia Garantida           | taxa de risadas                                              | 5; 1,4×         |
| `detetive`    | Detetive de Plantão         | taxa de perguntas                                            | 5; 1,4×         |
| `artista`     | Artista do Emoji            | emojis por mensagem                                          | 10; 1,5×        |
| `ligeiro`     | Resposta na Ponta da Língua | mediana das medianas ÷ mediana da pessoa (piso 0,5 min)      | 5 msgs; 2×      |
| `quebra-gelo` | Quebra-Gelo                 | taxa de inícios de conversa                                  | 3; 1,5×         |
| `invisivel`   | Modo Invisível (só grupo)   | 3+ pessoas e menos de 1/4 da média de mensagens (prioridade) | —               |
| `equilibrio`  | Equilíbrio em Pessoa        | quem não se encaixou em nenhum                               | —               |

Distribuição (gulosa e determinística): primeiro `invisivel`; depois os pares (pessoa, arquétipo) por pontuação
desc (empate → ordem canônica da pessoa → ordem da tabela); cada pessoa pega o primeiro par livre, e cada
arquétipo aceita no máximo `ceil(pessoas / arquétipos aplicáveis)` pessoas — num grupo, eles não saem todos
iguais. Quem sobrar fica com `equilibrio`.

## Destaques do perfil

Nesta ordem, cada um omitido quando o dado não existe ou é inválido (risada positiva abaixo de 0,5% aparece
como "menos de 1%"; o horário nobre só olha as 24 primeiras posições de `byHour`; o emoji favorito exige
contagem > 0): Mensagens · Horário nobre · Dia favorito
· Emoji favorito · **Palavra favorita** · Tempo de resposta · Risadas · Maior sequência · No grupo desde / Na
conversa desde. `trophyIds` = troféus ganhos ou empatados, na ordem de `trophies`.

## Privacidade (D1 / decisão 19)

- Título, frase e `valueLabel` dos troféus e os textos dos arquétipos **nunca** contêm palavras das mensagens
  (`topWords`) nem `SystemEvent.raw`: só nomes, números, emojis e datas. `computeTrophies` nem lê `topWords`.
- O único dado derivado de palavras é o destaque `FAVORITE_WORD_LABEL` ("Palavra favorita"). O link (Tarefa 8)
  deve recalcular os perfis com `topWords: []` (na conversa e em cada pessoa): o destaque some sozinho e o
  resto do perfil fica igual. Os troféus não mudam (testado).
