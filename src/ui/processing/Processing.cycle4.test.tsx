/**
 * Regressões do ciclo 4 da T6 (correções do orquestrador):
 * 1. horário finito mas fora da faixa do `Date` não chega à tela (a capa quebraria com RangeError);
 * 2. conversa a dois incoerente (sem `pair` ou com mais de 2 pessoas) é resposta inválida;
 * 3. progresso que volta para trás (etapa ou percentual) ou se repete encerra o job sem renovar o watchdog;
 * 4. o texto do erro vem sempre do código (texto customizado do worker é ignorado).
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.tsx';
import { PARSE_ERROR_MESSAGES } from '../../core/parser/index.ts';
import type { Report } from '../../core/types.ts';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { PROCESS_ERROR_MESSAGES } from '../../worker/protocol.ts';
import { ManualWorker } from '../testing/fakeWorkers.ts';
import { DEFAULT_TIMEOUTS, type WorkerLike } from './useChatProcessor.ts';

const input = () => screen.getByLabelText('Escolher o arquivo da conversa');
const progressbar = () => screen.getByRole('progressbar', { name: 'Progresso da leitura' });
const alert = () => screen.getByRole('alert');

function renderApp(path: string, createWorker: () => WorkerLike = () => new ManualWorker()) {
  window.history.replaceState(null, '', path);
  return render(<App createWorker={createWorker} />);
}

function start(): ManualWorker {
  renderApp('/estudio');
  fireEvent.change(input(), { target: { files: [new File(['x'], 'a.txt')] } });
  const worker = ManualWorker.instances.at(-1);
  if (!worker) throw new Error('nenhum worker criado');
  return worker;
}

const clone = (r: Report): Report => structuredClone(r);

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  ManualWorker.instances = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('achado 1: horário fora da faixa do Date', () => {
  const BAD = -8640000000000001;
  const cases: [string, (r: Report) => void][] = [
    ['range.start', (r) => (r.stats.range.start = BAD)],
    ['range.end', (r) => (r.stats.range.end = BAD)],
    ['longestSilence.start', (r) => (r.stats.longestSilence.start = BAD)],
    ['longestSilence.end', (r) => (r.stats.longestSilence.end = -BAD)],
    ['people[0].firstMessageAt', (r) => (r.stats.people[0]!.firstMessageAt = BAD)],
    ['people[0].lastMessageAt', (r) => (r.stats.people[0]!.lastMessageAt = -BAD)],
  ];
  it.each(cases)('%s → invalid_response, sem quebrar a tela', (_, mutate) => {
    const w = start();
    const report = clone(reportGrupo);
    mutate(report);
    act(() => w.emit({ type: 'done', jobId: w.jobId, report, warnings: [] }));
    expect(window.location.pathname).toBe('/estudio');
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
  });

  it('o limite exato (±8,64e15) ainda é aceito pelo validador', () => {
    const w = start();
    const report = clone(reportGrupo);
    report.stats.longestSilence.end = 8.64e15;
    act(() => w.emit({ type: 'done', jobId: w.jobId, report, warnings: [] }));
    expect(window.location.pathname).toBe('/relatorio');
  });
});

describe('achado 2: conversa a dois coerente (D2)', () => {
  it('dupla sem pair → invalid_response', () => {
    const w = start();
    const report = clone(reportDupla);
    delete report.stats.pair;
    act(() => w.emit({ type: 'done', jobId: w.jobId, report, warnings: [] }));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
  });

  it('dupla com 3 pessoas → invalid_response', () => {
    const w = start();
    const report = clone(reportGrupo);
    report.stats.isGroup = false;
    report.stats.pair = clone(reportDupla).stats.pair;
    act(() => w.emit({ type: 'done', jobId: w.jobId, report, warnings: [] }));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
  });

  it('grupo com pair → invalid_response', () => {
    const w = start();
    const report = clone(reportGrupo);
    report.stats.pair = clone(reportDupla).stats.pair;
    act(() => w.emit({ type: 'done', jobId: w.jobId, report, warnings: [] }));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
  });

  it('dupla válida continua abrindo a resenha', () => {
    const w = start();
    act(() => w.emit({ type: 'done', jobId: w.jobId, report: clone(reportDupla), warnings: [] }));
    expect(window.location.pathname).toBe('/relatorio');
  });
});

describe('achado 3: progresso que volta para trás ou se repete', () => {
  it.each([
    ['etapa anterior', { stage: 'reading', percent: 96 }],
    ['percentual menor', { stage: 'trophies', percent: 90 }],
    ['repetido', { stage: 'trophies', percent: 95 }],
  ] as const)('%s → invalid_response na hora, sem renovar o watchdog', (_, next) => {
    vi.useFakeTimers();
    const w = start();
    act(() => w.emit({ type: 'progress', jobId: w.jobId, stage: 'trophies', percent: 95 }));
    expect(progressbar()).toHaveAttribute('aria-valuenow', '95');
    act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.idleMs - 1));
    act(() => w.emit({ type: 'progress', jobId: w.jobId, ...next }));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
    expect(w.terminated).toBe(true);
    act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.idleMs + 1));
    expect(alert()).not.toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_timeout);
  });

  it('mesma porcentagem em etapa seguinte é válida (o reporter do worker pode mandar)', () => {
    const w = start();
    act(() => w.emit({ type: 'progress', jobId: w.jobId, stage: 'parsing', percent: 40 }));
    act(() => w.emit({ type: 'progress', jobId: w.jobId, stage: 'stats', percent: 40 }));
    expect(progressbar()).toHaveAttribute('aria-valuenow', '40');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('achado 4: texto do erro fixo por código', () => {
  it('ignora texto customizado do worker (código do parser)', () => {
    const w = start();
    act(() => w.emit({ type: 'error', jobId: w.jobId, error: { code: 'empty', message: 'texto qualquer' } }));
    expect(alert()).toHaveTextContent(PARSE_ERROR_MESSAGES.empty);
    expect(alert()).not.toHaveTextContent('texto qualquer');
  });

  it('ignora texto customizado do worker (código do processamento)', () => {
    const w = start();
    act(() =>
      w.emit({
        type: 'error',
        jobId: w.jobId,
        error: { code: 'progress_undelivered', message: 'exporte de novo' },
      }),
    );
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.progress_undelivered);
    expect(alert()).not.toHaveTextContent('exporte de novo');
  });
});
