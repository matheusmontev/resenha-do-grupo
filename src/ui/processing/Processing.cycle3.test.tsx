/**
 * Regressões do ciclo 3 da T6:
 * 1. `done` com listas ESPARSAS (tamanho certo, posição ausente) nunca substitui a resenha anterior;
 * 2. progresso fora do contrato (100, > 99, fracionário) encerra o job na hora e não renova o watchdog;
 * 3. falha ao entregar um resultado pronto não manda exportar a conversa de novo.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.tsx';
import type { Report } from '../../core/types.ts';
import { reportGrupo } from '../../mocks/index.ts';
import { handleRequest } from '../../worker/handler.ts';
import { PROCESS_ERROR_MESSAGES, type WorkerRequest, type WorkerResponse } from '../../worker/protocol.ts';
import { FIXTURES } from '../../worker/test-helpers.ts';
import { navigate } from '../router/router.ts';
import { ManualWorker } from '../testing/fakeWorkers.ts';
import { DEFAULT_TIMEOUTS, type WorkerLike } from './useChatProcessor.ts';

const h1 = () => screen.getByRole('heading', { level: 1 });
const input = () => screen.getByLabelText('Escolher o arquivo da conversa');
const progressbar = () => screen.getByRole('progressbar', { name: 'Progresso da leitura' });
const alert = () => screen.getByRole('alert');

function renderApp(path: string, createWorker: () => WorkerLike = () => new ManualWorker()) {
  window.history.replaceState(null, '', path);
  return render(<App createWorker={createWorker} />);
}

function choose(name: string, parts: BlobPart[] = ['x']) {
  fireEvent.change(input(), { target: { files: [new File(parts, name)] } });
}

function current(): ManualWorker {
  const worker = ManualWorker.instances.at(-1);
  if (!worker) throw new Error('nenhum worker criado');
  return worker;
}

/** Monta a resenha A (reportGrupo) e volta ao Estúdio já processando o arquivo B. */
function withPreviousReportThenStartB() {
  renderApp('/estudio');
  choose('a.txt');
  const a = current();
  act(() => a.emit({ type: 'done', jobId: a.jobId, report: reportGrupo, warnings: [] }));
  expect(window.location.pathname).toBe('/relatorio');
  act(() => navigate('/estudio'));
  choose('b.txt');
  return current();
}

/** Confere que a resenha A continua aberta e intacta, acessível pelo aviso do Estúdio. */
function expectPreviousReportIntact() {
  expect(window.location.pathname).toBe('/estudio');
  expect(screen.getByRole('heading', { name: 'A resenha anterior continua aberta' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Ver a resenha anterior' }));
  expect(window.location.pathname).toBe('/relatorio');
  expect(h1()).toHaveTextContent(reportGrupo.stats.title ?? '');
  // Nenhuma seção caiu no fallback de erro (o relatório mostrado é o A, completo).
  expect(screen.queryByText('Algo travou por aqui', { exact: false })).not.toBeInTheDocument();
}

const del = (target: object, key: string) => Reflect.deleteProperty(target, key);
const set = (target: object, key: string, value: unknown) => Reflect.set(target, key, value);

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  ManualWorker.instances = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('achado 1: done com listas esparsas não substitui a resenha anterior', () => {
  // Os 11 campos reproduzidos pelo QA (mais as variantes "só buracos" e "um buraco").
  const sparse: [string, (r: Report) => void][] = [
    [
      'stats.people e profiles (um buraco)',
      (r) => {
        del(r.stats.people, '0');
        del(r.profiles, '0');
      },
    ],
    [
      'stats.people e profiles (só buracos)',
      (r) => {
        set(r.stats, 'people', new Array(r.stats.people.length));
        set(r, 'profiles', new Array(r.profiles.length));
      },
    ],
    ['profiles', (r) => del(r.profiles, '1')],
    ['trophies', (r) => set(r, 'trophies', new Array(r.trophies.length))],
    ['byHour da pessoa', (r) => set(r.stats.people[0]!, 'byHour', new Array(24))],
    ['byWeekday da pessoa', (r) => set(r.stats.people[0]!, 'byWeekday', new Array(7))],
    ['heatmap', (r) => set(r.stats, 'heatmap', new Array(7))],
    ['linha do heatmap', (r) => set(r.stats.heatmap, '3', new Array(24))],
    ['byMonth', (r) => del(r.stats.byMonth, '0')],
    ['topEmojis', (r) => del(r.stats.topEmojis, '0')],
    ['replyPairs', (r) => del(r.stats.replyPairs, '0')],
    ['highlights do perfil', (r) => del(r.profiles[0]!.highlights, '0')],
  ];

  it.each(sparse)('%s → invalid_response, worker encerrado, resenha anterior intacta', (_label, breakIt) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = withPreviousReportThenStartB();
    const report = structuredClone(reportGrupo);
    report.stats.title = 'Resenha B';
    breakIt(report);
    act(() => b.emit({ type: 'progress', jobId: b.jobId, stage: 'trophies', percent: 99 }));
    // `structuredClone` faz o que o `postMessage` do worker faz (e preserva os buracos).
    act(() => b.deliver(structuredClone({ type: 'done', jobId: b.jobId, report, warnings: [] })));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
    expect(b.terminated).toBe(true);
    expectPreviousReportIntact();
    expect(screen.queryByText('Resenha B')).not.toBeInTheDocument();
    expect(errors).not.toHaveBeenCalled();
  });

  it('com a pessoa vendo a resenha anterior em /relatorio, o done esparso não a troca', () => {
    const b = withPreviousReportThenStartB();
    act(() => navigate('/relatorio'));
    const report = structuredClone(reportGrupo);
    report.stats.title = 'Resenha B';
    del(report.stats.people, '0');
    del(report.profiles, '0');
    act(() => b.deliver({ type: 'done', jobId: b.jobId, report, warnings: [] }));
    expect(h1()).toHaveTextContent(reportGrupo.stats.title ?? '');
    expect(screen.queryByText('Algo travou por aqui', { exact: false })).not.toBeInTheDocument();
  });

  it('warnings esparso também é resposta fora do contrato', () => {
    const b = withPreviousReportThenStartB();
    act(() => b.deliver({ type: 'done', jobId: b.jobId, report: reportGrupo, warnings: new Array(2) }));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
    expectPreviousReportIntact();
  });
});

describe('achado 2: progresso fora do contrato encerra o job sem renovar o watchdog', () => {
  it.each([100, 180, -1, 50.5])(
    'percent %s como 1ª mensagem, no fim do prazo inicial → invalid_response na hora',
    (percent) => {
      vi.useFakeTimers();
      renderApp('/estudio');
      choose('a.txt');
      const w = current();
      act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.startMs - 1));
      act(() => w.emit({ type: 'progress', jobId: w.jobId, stage: 'trophies', percent }));
      expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
      expect(w.terminated).toBe(true);
      // Nada de watchdog renovado: o erro continua sendo o de resposta inválida, não `worker_timeout`.
      act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.idleMs + 1));
      expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
      expect(alert()).not.toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_timeout);
    },
  );

  it('percent 100 depois de progresso válido → erro na hora (não 99% por mais 180 s)', () => {
    vi.useFakeTimers();
    const b = withPreviousReportThenStartB();
    act(() => b.emit({ type: 'progress', jobId: b.jobId, stage: 'stats', percent: 80 }));
    expect(progressbar()).toHaveAttribute('aria-valuenow', '80');
    act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.idleMs - 1));
    act(() => b.emit({ type: 'progress', jobId: b.jobId, stage: 'trophies', percent: 100 }));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
    expect(b.terminated).toBe(true);
    act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.idleMs + 1));
    expect(alert()).not.toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_timeout);
    expectPreviousReportIntact();
  });

  it('o 100% da barra só aparece com o done (progresso 99 + done válido conclui)', () => {
    renderApp('/estudio');
    choose('a.txt');
    const w = current();
    act(() => w.emit({ type: 'progress', jobId: w.jobId, stage: 'trophies', percent: 99 }));
    expect(progressbar()).toHaveAttribute('aria-valuenow', '99');
    act(() => w.emit({ type: 'done', jobId: w.jobId, report: reportGrupo, warnings: [] }));
    expect(window.location.pathname).toBe('/relatorio');
  });
});

/**
 * Worker que roda o pipeline real, mas cujo `postMessage` do `done` falha (ex.: `DataCloneError`), como um
 * worker de verdade em que só a entrega do resultado pronto deu errado.
 */
class DoneUndeliverableWorker implements WorkerLike {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  terminated = false;
  running: Promise<void> = Promise.resolve();

  postMessage(message: WorkerRequest): void {
    const pending: WorkerResponse[] = [];
    this.running = handleRequest(message, (response) => {
      if (response.type === 'done') throw new DOMException('não clonável', 'DataCloneError');
      pending.push(response);
    }).then(async () => {
      for (const response of pending) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (!this.terminated) this.onmessage?.(new MessageEvent('message', { data: response }));
      }
    });
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('achado 3: falha ao entregar o resultado pronto', () => {
  it('mostra result_undelivered (sem mandar exportar de novo) e mantém a resenha anterior', async () => {
    const undeliverable = new DoneUndeliverableWorker();
    // 1º arquivo: worker manual (resenha A); 2º: o pipeline real que não consegue entregar o `done`.
    const workers: WorkerLike[] = [new ManualWorker(), undeliverable];
    renderApp('/estudio', () => workers.shift() ?? new ManualWorker());
    choose('a.txt');
    const a = current();
    act(() => a.emit({ type: 'done', jobId: a.jobId, report: reportGrupo, warnings: [] }));
    act(() => navigate('/estudio'));
    choose('d.txt', [FIXTURES.duplaAndroid]);
    await act(() => undeliverable.running);
    await waitFor(() => expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.result_undelivered));
    expect(alert()).not.toHaveTextContent(/export/i);
    expect(alert()).not.toHaveTextContent(PROCESS_ERROR_MESSAGES.unexpected);
    expect(undeliverable.terminated).toBe(true);
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    expectPreviousReportIntact();
  });
});
