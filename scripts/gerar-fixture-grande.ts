/**
 * Gera uma conversa SINTÉTICA grande (padrão: 100 mil mensagens) para QA manual no Estúdio.
 *
 *   npm run gerar:fixture-grande                     # tests/fixtures/conversa-grande.local.txt
 *   npm run gerar:fixture-grande -- 250000 saida.local.txt
 *
 * O arquivo gerado termina em `.local.txt` (ignorado pelo git): nunca commite. Os testes não dependem dele
 * (geram a conversa em memória com `generateLargeChat`).
 */
import { writeFileSync } from 'node:fs';
import { generateLargeChat } from '../tests/fixtures/conversa-grande.ts';

const [countArg, outArg] = process.argv.slice(2);
const messages = countArg === undefined ? 100_000 : Number(countArg);
if (!Number.isSafeInteger(messages) || messages < 2) {
  console.error(`Número de mensagens inválido: ${countArg}`);
  process.exit(1);
}
const out = outArg ?? 'tests/fixtures/conversa-grande.local.txt';
if (!out.endsWith('.local.txt')) {
  console.error('O arquivo de saída precisa terminar em .local.txt (ignorado pelo git).');
  process.exit(1);
}
const text = generateLargeChat({ messages });
writeFileSync(out, text, 'utf8');
console.log(`${messages} mensagens → ${out} (${(Buffer.byteLength(text) / 1024 / 1024).toFixed(1)} MB)`);
