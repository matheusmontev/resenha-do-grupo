import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.tsx';
import { PARSE_ERROR_MESSAGES } from '../../core/parser/errors.ts';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import lixoNoInicio from '../../../tests/fixtures/lixo-no-inicio.txt?raw';
import { PROCESS_ERROR_MESSAGES, type WorkerRequest } from '../../worker/protocol.ts';
import { FIXTURES } from '../../worker/test-helpers.ts';
import { navigate } from '../router/router.ts';
import { STAGE_LABELS } from '../studio/stageLabels.ts';
import { InlineWorker, ManualWorker } from '../testing/fakeWorkers.ts';
import { DEFAULT_TIMEOUTS, useChatProcessor, type ProcessorResult } from './useChatProcessor.ts';

const h1 = () => screen.getByRole('heading', { level: 1 });
const input = () => screen.getByLabelText('Escolher o arquivo da conversa');
const progressbar = () => screen.getByRole('progressbar', { name: 'Progresso da leitura' });
const alert = () => screen.getByRole('alert');

function renderApp(path: string, createWorker: () => InlineWorker | ManualWorker) {
  window.history.replaceState(null, '', path);
  return render(<App createWorker={createWorker} />);
}

function choose(parts: BlobPart[], name: string) {
  const file = new File(parts, name);
  fireEvent.change(input(), { target: { files: [file] } });
  return file;
}

function current(): ManualWorker {
  const worker = ManualWorker.instances.at(-1);
  if (!worker) throw new Error('nenhum worker criado');
  return worker;
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  ManualWorker.instances = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('avisos da leitura (achado 1)', () => {
  it('linhas ignoradas aparecem no /relatorio como aviso acionável', async () => {
    renderApp('/estudio', () => new InlineWorker());
    choose([lixoNoInicio], 'conversa.txt');
    await waitFor(() => expect(window.location.pathname).toBe('/relatorio'));
    const aside = screen.getByRole('complementary', { name: 'Avisos da leitura' });
    expect(aside).toHaveTextContent(/Ignoramos \d+ linhas?/);
    expect(aside).toHaveTextContent('exporte a conversa de novo');
  });

  it('sem avisos, nada aparece', async () => {
    renderApp('/estudio', () => new InlineWorker());
    choose([FIXTURES.duplaAndroid], 'dupla.txt');
    await waitFor(() => expect(window.location.pathname).toBe('/relatorio'));
    expect(screen.queryByRole('complementary', { name: 'Avisos da leitura' })).not.toBeInTheDocument();
  });

  it('os avisos ficam fora do Report entregue ao app', async () => {
    const results: ProcessorResult[] = [];
    const { result } = renderHook(() =>
      useChatProcessor({ onResult: (r) => results.push(r), createWorker: () => new InlineWorker() }),
    );
    act(() => result.current.start(new File([lixoNoInicio], 'c.txt')));
    await waitFor(() => expect(results).toHaveLength(1));
    expect(results[0]?.warnings.length).toBeGreaterThan(0);
    expect(JSON.stringify(results[0]?.report)).not.toContain('Ignoramos');
  });
});

describe('legenda e 100% (achados 3 e 4)', () => {
  it('a legenda segue a etapa real do worker, não o percentual', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    const label = () => screen.getByText(/%/).closest('p');
    expect(label()).toHaveTextContent(STAGE_LABELS.reading);
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'parsing', percent: 70 }));
    expect(label()).toHaveTextContent(STAGE_LABELS.parsing);
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'stats', percent: 75 }));
    expect(label()).toHaveTextContent(STAGE_LABELS.stats);
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'trophies', percent: 99 }));
    expect(label()).toHaveTextContent(STAGE_LABELS.trophies);
    expect(label()).not.toHaveTextContent(/troféu/i);
  });

  it('nenhuma legenda fala em troféus (o adaptador ainda não gera troféus)', () => {
    expect(Object.values(STAGE_LABELS).join(' ')).not.toMatch(/troféu/i);
  });

  it('o progresso para em 99% até o done; se a entrega falhar, vira erro sem ter mostrado 100%', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'trophies', percent: 99 }));
    expect(progressbar()).toHaveAttribute('aria-valuenow', '99');
    act(() =>
      worker.emit({
        type: 'error',
        jobId: worker.jobId,
        error: { code: 'result_undelivered', message: PROCESS_ERROR_MESSAGES.result_undelivered },
      }),
    );
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.result_undelivered);
  });
});

describe('falhas do worker e do arquivo (achado 5)', () => {
  it('arquivo local que não pode ser lido → pede outra cópia local, pelo pipeline real', async () => {
    renderApp('/estudio', () => new InlineWorker());
    const file = new File(['x'], 'conversa.txt');
    // O leitor lê o arquivo em blocos (`slice(...).arrayBuffer()`): todo bloco falha.
    const unreadable = () => Promise.reject(new DOMException('arquivo sumiu', 'NotReadableError'));
    Object.defineProperty(file, 'arrayBuffer', { value: unreadable });
    Object.defineProperty(file, 'slice', { value: () => ({ arrayBuffer: unreadable }) });
    fireEvent.change(input(), { target: { files: [file] } });
    await waitFor(() => expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.file_unreadable));
  });

  it('worker cai antes de responder → worker_failed (não começou)', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    act(() => current().crash());
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_failed);
  });

  it('worker cai depois do progresso (ex.: 82%) → worker_interrupted, e dá para tentar de novo', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'stats', percent: 82 }));
    act(() => worker.crash());
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_interrupted);
    expect(alert()).not.toHaveTextContent('começar');
    expect(worker.terminated).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(input()).toBeInTheDocument();
  });

  it('onmessageerror antes de qualquer resposta → worker_failed', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    act(() => current().onmessageerror?.(new MessageEvent('messageerror')));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_failed);
    expect(current().terminated).toBe(true);
  });

  it('onmessageerror depois do progresso → worker_interrupted', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'trophies', percent: 95 }));
    act(() => worker.onmessageerror?.(new MessageEvent('messageerror')));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_interrupted);
  });

  it('postMessage que lança (ex.: arquivo que não pode ser clonado) → worker_failed e worker encerrado', () => {
    class ThrowingWorker extends ManualWorker {
      override postMessage(message: WorkerRequest): void {
        super.postMessage(message);
        throw new DOMException('não deu para clonar', 'DataCloneError');
      }
    }
    renderApp('/estudio', () => new ThrowingWorker());
    choose(['x'], 'conversa.txt');
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_failed);
    expect(current().terminated).toBe(true);
  });

  it('falha num arquivo novo mantém a resenha anterior acessível', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'primeira.txt');
    const first = current();
    act(() => first.emit({ type: 'done', jobId: first.jobId, report: reportGrupo, warnings: [] }));
    expect(window.location.pathname).toBe('/relatorio');
    act(() => navigate('/estudio'));
    choose(['y'], 'segunda.txt');
    const second = current();
    act(() =>
      second.emit({
        type: 'error',
        jobId: second.jobId,
        error: { code: 'unsupported_format', message: PARSE_ERROR_MESSAGES.unsupported_format },
      }),
    );
    expect(alert()).toHaveTextContent(PARSE_ERROR_MESSAGES.unsupported_format);
    expect(screen.getByRole('heading', { name: 'A resenha anterior continua aberta' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Ver a resenha anterior' }));
    expect(h1()).toHaveTextContent(reportGrupo.stats.title ?? '');
    // Voltar ao Estúdio: o erro já foi visto, o envio está pronto para outro arquivo.
    act(() => navigate('/estudio'));
    expect(input()).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sua resenha está pronta' })).toBeInTheDocument();
  });
});

describe('watchdog (achado 6)', () => {
  it('worker que nunca responde → worker_timeout depois do prazo de início', () => {
    vi.useFakeTimers();
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.startMs - 1));
    expect(progressbar()).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_timeout);
    expect(worker.terminated).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(input()).toBeInTheDocument();
  });

  it('cada progresso reinicia o prazo: processamento longo com progresso não é interrompido', () => {
    vi.useFakeTimers();
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    // O worker real manda o progresso 0 assim que começa (dentro do prazo de início).
    act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.startMs - 1_000));
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'reading', percent: 0 }));
    for (let percent = 1; percent <= 10; percent++) {
      act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.idleMs - 1_000));
      act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'parsing', percent }));
    }
    expect(progressbar()).toHaveAttribute('aria-valuenow', '10');
    expect(worker.terminated).toBe(false);
    act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.idleMs));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_timeout);
    expect(worker.terminated).toBe(true);
  });

  it('o prazo de inatividade é longo (estatísticas de conversas enormes não mandam progresso)', () => {
    expect(DEFAULT_TIMEOUTS.idleMs).toBeGreaterThanOrEqual(120_000);
    expect(DEFAULT_TIMEOUTS.startMs).toBeGreaterThanOrEqual(10_000);
  });

  it('cancelar, terminar ou falhar desliga o watchdog (nenhum erro tardio)', () => {
    vi.useFakeTimers();
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'a.txt');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.idleMs * 2));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    choose(['y'], 'b.txt');
    const worker = current();
    act(() => worker.emit({ type: 'done', jobId: worker.jobId, report: reportDupla, warnings: [] }));
    act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.idleMs * 2));
    expect(window.location.pathname).toBe('/relatorio');
    expect(h1()).toHaveTextContent(reportDupla.stats.title ?? '');
  });

  it('resposta que chega depois do timeout é ignorada', () => {
    vi.useFakeTimers();
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.startMs));
    worker.terminated = false;
    act(() => worker.emit({ type: 'done', jobId: worker.jobId, report: reportGrupo, warnings: [] }));
    expect(window.location.pathname).toBe('/estudio');
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_timeout);
  });
});

describe('start direto (achado 7, base do share target da T9)', () => {
  it('começar B enquanto A processa: A é encerrado e só B publica resultado', () => {
    const results: ProcessorResult[] = [];
    const { result } = renderHook(() =>
      useChatProcessor({ onResult: (r) => results.push(r), createWorker: () => new ManualWorker() }),
    );
    act(() => result.current.start(new File(['a'], 'a.txt')));
    const a = current();
    act(() => a.emit({ type: 'progress', jobId: a.jobId, stage: 'parsing', percent: 40 }));
    act(() => result.current.start(new File(['b'], 'b.txt')));
    const b = current();
    expect(b).not.toBe(a);
    expect(a.terminated).toBe(true);
    expect(result.current.state).toMatchObject({ status: 'processing', progress: 0, fileName: 'b.txt' });

    // Mesmo que A ainda consiga responder, nada dele vale.
    a.terminated = false;
    act(() => a.emit({ type: 'progress', jobId: a.jobId, stage: 'stats', percent: 90 }));
    act(() => a.emit({ type: 'done', jobId: a.jobId, report: reportGrupo, warnings: [] }));
    expect(results).toEqual([]);
    expect(result.current.state.progress).toBe(0);

    act(() => b.emit({ type: 'done', jobId: b.jobId, report: reportDupla, warnings: ['aviso de B'] }));
    expect(results).toEqual([{ report: reportDupla, warnings: ['aviso de B'] }]);
    expect(result.current.state.status).toBe('idle');
  });

  it('B com o jobId de A é ignorado (cada start tem jobId novo)', () => {
    const results: ProcessorResult[] = [];
    const { result } = renderHook(() =>
      useChatProcessor({ onResult: (r) => results.push(r), createWorker: () => new ManualWorker() }),
    );
    act(() => result.current.start(new File(['a'], 'a.txt')));
    const oldJob = current().jobId;
    act(() => result.current.start(new File(['b'], 'b.txt')));
    const b = current();
    act(() => b.emit({ type: 'done', jobId: oldJob, report: reportGrupo, warnings: [] }));
    expect(results).toEqual([]);
  });
});

describe('arquivo solto fora da área de envio (achado 8)', () => {
  it('dragover/drop de arquivo fora da área são bloqueados (o navegador não abre o arquivo na aba)', () => {
    renderApp('/exemplo', () => new ManualWorker());
    const notPreventedOver = fireEvent.dragOver(document.body, { dataTransfer: { types: ['Files'] } });
    const notPreventedDrop = fireEvent.drop(document.body, { dataTransfer: { types: ['Files'], files: [] } });
    expect(notPreventedOver).toBe(false);
    expect(notPreventedDrop).toBe(false);
    expect(window.location.pathname).toBe('/exemplo');
  });

  it('arrastar texto (não arquivo) continua normal', () => {
    renderApp('/exemplo', () => new ManualWorker());
    expect(fireEvent.dragOver(document.body, { dataTransfer: { types: ['text/plain'] } })).toBe(true);
    expect(fireEvent.drop(document.body, { dataTransfer: { types: ['text/plain'] } })).toBe(true);
  });

  it('soltar na área de envio continua começando o processamento', () => {
    renderApp('/estudio', () => new ManualWorker());
    const zone = screen.getByText('Solte aqui o arquivo da conversa').closest('label');
    expect(zone).not.toBeNull();
    fireEvent.drop(zone as HTMLElement, {
      dataTransfer: { types: ['Files'], files: [new File(['x'], 'solta.txt')] },
    });
    expect(current().requests).toHaveLength(1);
    expect(progressbar()).toBeInTheDocument();
  });

  it('o bloqueio sai junto com o app', () => {
    const { unmount } = renderApp('/exemplo', () => new ManualWorker());
    unmount();
    expect(fireEvent.dragOver(document.body, { dataTransfer: { types: ['Files'] } })).toBe(true);
  });
});
