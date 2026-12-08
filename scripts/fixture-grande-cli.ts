/**
 * Lógica do `npm run gerar:fixture-grande` (separada do script para ser testada).
 * Grava em modo EXCLUSIVO (`wx`): se o arquivo de saída já existir, falha com mensagem clara e não
 * altera nada (nem um `.local.txt` antigo).
 */
import { writeFileSync } from 'node:fs';
import { generateLargeChat } from '../tests/fixtures/conversa-grande.ts';

export const DEFAULT_OUTPUT = 'tests/fixtures/conversa-grande.local.txt';

export interface CliIO {
  log(message: string): void;
  error(message: string): void;
}

/** Roda o gerador com os argumentos `[mensagens] [saída]`. Devolve o código de saída do processo. */
export function runCli(args: readonly string[], io: CliIO): number {
  const [countArg, outArg] = args;
  const messages = countArg === undefined ? 100_000 : Number(countArg);
  if (!Number.isSafeInteger(messages) || messages < 2) {
    io.error(`Número de mensagens inválido: ${countArg}. Use um inteiro ≥ 2 (ex.: 100000).`);
    return 1;
  }
  const out = outArg ?? DEFAULT_OUTPUT;
  if (!out.endsWith('.local.txt')) {
    io.error('O arquivo de saída precisa terminar em .local.txt (ignorado pelo git).');
    return 1;
  }
  const text = generateLargeChat({ messages });
  try {
    writeFileSync(out, text, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if ((error as { code?: unknown }).code === 'EEXIST') {
      io.error(`${out} já existe e não foi alterado. Apague ou renomeie o arquivo, ou escolha outra saída.`);
    } else {
      io.error(`Não deu para gravar ${out}: ${(error as Error).message}`);
    }
    return 1;
  }
  io.log(`${messages} mensagens → ${out} (${(Buffer.byteLength(text) / 1024 / 1024).toFixed(1)} MB)`);
  return 0;
}
