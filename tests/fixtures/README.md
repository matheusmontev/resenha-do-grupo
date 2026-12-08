# Fixtures

Somente conversas **sintéticas** (inventadas). Nunca coloque aqui uma exportação real, nem anonimizada.
Conversas reais para QA local ficam em `/conversas-reais/` ou em arquivos `*.local.txt` (ignorados pelo git).

## Conversas do parser (Tarefa 2)

Todas inventadas. Os caracteres invisíveis (U+200E, U+202F, U+00A0, U+202A/U+202C) estão gravados de verdade
nos arquivos, como na exportação real. CRLF é testado com `replaceAll('\n', '\r\n')` (o `.gitattributes` força LF).

| Arquivo                 | Variante                                                                            |
| ----------------------- | ----------------------------------------------------------------------------------- |
| `android-grupo.txt`     | Android 24 h, ano com 4 dígitos, grupo, eventos de sistema, mídia oculta, telefone  |
| `android-12h.txt`       | Android 12 h (`AM`/`PM` com U+202F, `p.m.`, `a.m.`), ano com 2 dígitos              |
| `android-com-midia.txt` | Android exportado com mídia (`IMG-….jpg (arquivo anexado)`)                         |
| `iphone-grupo.txt`      | iPhone 24 h com segundos, sistema assinado pelo nome do grupo com U+200E, mídia     |
| `iphone-12h.txt`        | iPhone 12 h sem segundos, ano com 2 dígitos                                         |
| `dupla-android.txt`     | Conversa a dois (Android)                                                           |
| `dupla-iphone.txt`      | Conversa a dois (iPhone), aviso de criptografia atribuído à pessoa, chamada perdida |
| `ingles-android.txt`    | Exportação em inglês → `unsupported_language`                                       |
| `data-mes-primeiro.txt` | Datas mm/dd (mês > 12) → `unsupported_language`                                     |
| `uma-pessoa.txt`        | Só 1 autor → `too_few_participants`                                                 |
| `lixo-no-inicio.txt`    | Linhas não reconhecidas no começo e depois de evento → `warnings`                   |
| `nao-e-conversa.txt`    | Texto qualquer → `unsupported_format`                                               |
