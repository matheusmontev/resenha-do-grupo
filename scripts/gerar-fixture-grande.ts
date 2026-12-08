/**
 * Gera uma conversa SINTÉTICA grande (padrão: 100 mil mensagens) para QA manual no Estúdio.
 *
 *   npm run gerar:fixture-grande                     # tests/fixtures/conversa-grande.local.txt
 *   npm run gerar:fixture-grande -- 250000 saida.local.txt
 *
 * O arquivo gerado termina em `.local.txt` (ignorado pelo git): nunca commite. Se ele já existir, o script
 * falha sem alterar nada. Os testes não dependem dele (geram a conversa em memória com `generateLargeChat`).
 */
import { runCli } from './fixture-grande-cli.ts';

process.exitCode = runCli(process.argv.slice(2), {
  log: (message) => console.log(message),
  error: (message) => console.error(message),
});
