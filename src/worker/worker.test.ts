import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkerResponse } from './protocol.ts';
import { FIXTURES, namedBlob } from './test-helpers.ts';

/** `self` falso de um worker dedicado: guarda o `onmessage` que o `worker.ts` registra. */
function fakeScope(postMessage: (message: WorkerResponse) => void) {
  const scope = { onmessage: null as ((event: { data: unknown }) => void) | null, postMessage };
  vi.stubGlobal('self', scope);
  return scope;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('worker.ts (ponto de entrada)', () => {
  it('liga onmessage → handleRequest → postMessage', async () => {
    const posted: WorkerResponse[] = [];
    const scope = fakeScope((m) => posted.push(m));
    await import('./worker.ts');
    expect(scope.onmessage).toBeTypeOf('function');
    scope.onmessage?.({
      data: { type: 'start', jobId: 9, file: namedBlob([FIXTURES.duplaAndroid], 'd.txt') },
    });
    await vi.waitFor(() => expect(posted.at(-1)?.type).toBe('done'));
    expect(posted.every((m) => m.jobId === 9)).toBe(true);
  });

  it('se nem o error puder ser entregue, lança um erro fixo fora da promessa (vira onerror na UI)', async () => {
    vi.useFakeTimers();
    const scope = fakeScope(() => {
      throw new Error('DataCloneError com segredo');
    });
    const { DELIVERY_FAILURE_MESSAGE } = await import('./worker.ts');
    scope.onmessage?.({ data: { type: 'start', jobId: 1 } });
    // Deixa a promessa do handler rejeitar e o `catch` agendar o erro.
    for (let i = 0; i < 10 && vi.getTimerCount() === 0; i++) await Promise.resolve();
    expect(vi.getTimerCount()).toBe(1);
    expect(() => vi.runAllTimers()).toThrow(DELIVERY_FAILURE_MESSAGE);
  });
});
