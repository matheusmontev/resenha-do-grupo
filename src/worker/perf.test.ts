import { describe, expect, it } from 'vitest';
import { checkReport } from '../core/invariants.ts';
import { generateLargeChat } from '../../tests/fixtures/conversa-grande.ts';
import { processExport } from './pipeline.ts';
import { namedBlob } from './test-helpers.ts';

/**
 * Meta do plano (Tarefa 6): pipeline completo (`readExport` → `parseChat` → `computeStats` → `Report`) com
 * 100 mil mensagens em < 5 s. Usa o MELHOR de 3 execuções para não ficar instável numa máquina de CI ocupada.
 * A conversa é sintética e gerada em memória (nada é gravado no repositório).
 */
describe('desempenho do pipeline', () => {
  it('100 mil mensagens em < 5 s (melhor de 3)', { timeout: 60_000 }, async () => {
    const text = generateLargeChat({ messages: 100_000 });
    const file = namedBlob([text], 'Conversa do WhatsApp com Resenha Sintética.txt');
    const times: number[] = [];
    let messages = 0;
    for (let run = 0; run < 3; run++) {
      const start = performance.now();
      const { report } = await processExport(file);
      times.push(performance.now() - start);
      messages = report.stats.totals.messages;
      if (run === 0) expect(checkReport(report)).toEqual([]);
    }
    const best = Math.min(...times);
    console.info(
      `[desempenho] ${messages} mensagens: melhor ${best.toFixed(0)} ms (${times.map((t) => t.toFixed(0)).join(' / ')} ms)`,
    );
    expect(messages).toBe(100_000);
    expect(best).toBeLessThan(5_000);
  });
});
