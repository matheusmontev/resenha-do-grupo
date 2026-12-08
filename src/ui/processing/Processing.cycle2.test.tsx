import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.tsx';
import { PARSE_ERROR_MESSAGES } from '../../core/parser/errors.ts';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { PROCESS_ERROR_MESSAGES, type ProcessingStage } from '../../worker/protocol.ts';
import { navigate } from '../router/router.ts';
import { Studio } from '../studio/Studio.tsx';
import { STAGE_LABELS } from '../studio/stageLabels.ts';
import { ManualWorker } from '../testing/fakeWorkers.ts';
import { DEFAULT_TIMEOUTS } from './useChatProcessor.ts';

const h1 = () => screen.getByRole('heading', { level: 1 });
const input = () => screen.getByLabelText('Escolher o arquivo da conversa');
const progressbar = () => screen.getByRole('progressbar', { name: 'Progresso da leitura' });
const alert = () => screen.getByRole('alert');
const zone = () => screen.getByText('Solte aqui o arquivo da conversa').closest('label') as HTMLElement;

function renderApp(path: string) {
  window.history.replaceState(null, '', path);
  return render(<App createWorker={() => new ManualWorker()} />);
}

function choose(name: string) {
  fireEvent.change(input(), { target: { files: [new File(['x'], name)] } });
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

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  ManualWorker.instances = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('achado 1: done inválido não substitui a última resenha válida', () => {
  it.each([
    ['report incompleto', { stats: {} }],
    ['report sem perfis', { ...reportDupla, profiles: [] }],
    ['report com pessoa sem byHour', { ...reportDupla, stats: { ...reportDupla.stats, people: [] } }],
    ['sem report', undefined],
  ])('%s → erro imediato, resenha anterior intacta', (_label, report) => {
    const b = withPreviousReportThenStartB();
    act(() => b.deliver({ type: 'done', jobId: b.jobId, report, warnings: [] }));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
    expect(b.terminated).toBe(true);
    expect(window.location.pathname).toBe('/estudio');
    fireEvent.click(screen.getByRole('link', { name: 'Ver a resenha anterior' }));
    expect(h1()).toHaveTextContent(reportGrupo.stats.title ?? '');
  });

  it('com a pessoa vendo a resenha anterior em /relatorio, o done inválido não a troca', () => {
    const b = withPreviousReportThenStartB();
    act(() => navigate('/relatorio'));
    act(() => b.deliver({ type: 'done', jobId: b.jobId, report: { stats: {} }, warnings: [] }));
    expect(h1()).toHaveTextContent(reportGrupo.stats.title ?? '');
    expect(screen.queryByText('Algo travou por aqui', { exact: false })).not.toBeInTheDocument();
  });

  it('done válido com a pessoa em /relatorio troca a resenha sem navegar (Testador, item 7)', () => {
    const b = withPreviousReportThenStartB();
    act(() => navigate('/relatorio'));
    act(() => b.emit({ type: 'done', jobId: b.jobId, report: reportDupla, warnings: [] }));
    expect(window.location.pathname).toBe('/relatorio');
    expect(h1()).toHaveTextContent(reportDupla.stats.title ?? '');
  });
});

describe('achado 2: warnings ausente ou inválido nunca prende em 99%', () => {
  it('done sem warnings conclui na hora (vale [])', () => {
    renderApp('/estudio');
    choose('a.txt');
    const w = current();
    act(() => w.emit({ type: 'progress', jobId: w.jobId, stage: 'trophies', percent: 99 }));
    act(() => w.deliver({ type: 'done', jobId: w.jobId, report: reportDupla }));
    expect(window.location.pathname).toBe('/relatorio');
    expect(screen.queryByRole('complementary', { name: 'Avisos da leitura' })).not.toBeInTheDocument();
  });

  it.each([
    ['lista com não-texto', [1]],
    ['texto em vez de lista', 'aviso'],
    ['objeto', { a: 1 }],
  ])('warnings inválido (%s) → erro imediato e resenha anterior intacta', (_label, warnings) => {
    const b = withPreviousReportThenStartB();
    act(() => b.emit({ type: 'progress', jobId: b.jobId, stage: 'trophies', percent: 99 }));
    act(() => b.deliver({ type: 'done', jobId: b.jobId, report: reportDupla, warnings }));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
    expect(screen.getByRole('heading', { name: 'A resenha anterior continua aberta' })).toBeInTheDocument();
  });
});

describe('achado 3: só mensagens válidas do job atual contam como resposta', () => {
  it.each([
    [
      'de outro job',
      (w: ManualWorker) => ({ type: 'progress', jobId: w.jobId + 1, stage: 'stats', percent: 80 }),
    ],
    ['sem jobId', () => ({ type: 'progress', stage: 'stats', percent: 80 })],
    ['que não é objeto', () => 'progress'],
  ])('mensagem %s seguida de queda → "não começou" (worker_failed), não "interrompeu"', (_label, make) => {
    renderApp('/estudio');
    choose('a.txt');
    const w = current();
    act(() => w.deliver(make(w)));
    expect(progressbar()).toHaveAttribute('aria-valuenow', '0');
    act(() => w.crash());
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_failed);
  });

  it('mensagem válida do job atual seguida de queda → worker_interrupted', () => {
    renderApp('/estudio');
    choose('a.txt');
    const w = current();
    act(() => w.emit({ type: 'progress', jobId: w.jobId, stage: 'reading', percent: 0 }));
    act(() => w.crash());
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_interrupted);
  });

  it('mensagem de outro job não renova o watchdog', () => {
    vi.useFakeTimers();
    renderApp('/estudio');
    choose('a.txt');
    const w = current();
    act(() => vi.advanceTimersByTime(DEFAULT_TIMEOUTS.startMs - 1));
    act(() => w.deliver({ type: 'progress', jobId: w.jobId + 1, stage: 'stats', percent: 80 }));
    act(() => w.deliver({ type: 'progress', stage: 'stats', percent: 80 }));
    act(() => vi.advanceTimersByTime(1));
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_timeout);
  });

  it('onerror impede o erro padrão do navegador (preventDefault)', () => {
    renderApp('/estudio');
    choose('a.txt');
    const event = current().crash();
    expect(event.defaultPrevented).toBe(true);
  });
});

describe('achado 4: falha ao iniciar orienta "Tentar de novo" antes de recarregar', () => {
  it('a mensagem põe "Tentar de novo" primeiro e avisa que recarregar apaga a resenha', () => {
    const message = PROCESS_ERROR_MESSAGES.worker_failed;
    expect(message.indexOf('Tentar de novo')).toBeGreaterThanOrEqual(0);
    expect(message.indexOf('Tentar de novo')).toBeLessThan(message.indexOf('recarregue'));
    expect(message).toContain('a resenha aberta some');
    for (const code of ['worker_interrupted', 'worker_timeout', 'invalid_response'] as const) {
      const m = PROCESS_ERROR_MESSAGES[code];
      expect(m.indexOf('Tentar de novo')).toBeGreaterThanOrEqual(0);
      if (m.includes('recarregue')) expect(m.indexOf('Tentar de novo')).toBeLessThan(m.indexOf('recarregue'));
    }
  });

  it('"Tentar de novo" depois da falha ao iniciar reabre o envio e mantém a resenha anterior', () => {
    const b = withPreviousReportThenStartB();
    act(() => b.crash());
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_failed);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(input()).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sua resenha está pronta' })).toBeInTheDocument();
  });
});

describe('achado 6: Ctrl/⌘/Shift+clique em "Ver a resenha anterior" mantém o comportamento nativo', () => {
  function withError() {
    const b = withPreviousReportThenStartB();
    act(() =>
      b.emit({
        type: 'error',
        jobId: b.jobId,
        error: { code: 'unsupported_format', message: PARSE_ERROR_MESSAGES.unsupported_format },
      }),
    );
    return screen.getByRole('link', { name: 'Ver a resenha anterior' });
  }

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['⌘', { metaKey: true }],
    ['Shift', { shiftKey: true }],
    ['Alt', { altKey: true }],
    ['botão do meio', { button: 1 }],
  ])('%s+clique não limpa o erro nem navega nesta aba', (_label, init) => {
    const link = withError();
    expect(link).toHaveAttribute('href', '/relatorio');
    fireEvent.click(link, init);
    expect(window.location.pathname).toBe('/estudio');
    expect(alert()).toHaveTextContent(PARSE_ERROR_MESSAGES.unsupported_format);
  });

  it('clique simples navega e limpa o erro', () => {
    fireEvent.click(withError());
    expect(window.location.pathname).toBe('/relatorio');
    act(() => navigate('/estudio'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(input()).toBeInTheDocument();
  });
});

describe('legenda pela etapa, não pelo percentual (Testador, ciclo 2)', () => {
  it.each<[ProcessingStage, number]>([
    ['stats', 92],
    ['stats', 99],
    ['parsing', 10],
    ['parsing', 80],
    ['reading', 50],
    ['trophies', 20],
  ])('etapa %s com %s%% → legenda da etapa', (stage, progress) => {
    render(
      <Studio
        status="processing"
        progress={progress}
        stage={stage}
        onFile={vi.fn()}
        onCancel={vi.fn()}
        onRetry={vi.fn()}
      />,
    );
    const label = screen.getByText(`${progress}%`).closest('p');
    expect(label).toHaveTextContent(STAGE_LABELS[stage]);
    for (const other of Object.values(STAGE_LABELS)) {
      if (other !== STAGE_LABELS[stage]) expect(label).not.toHaveTextContent(other);
    }
  });

  it('pelo app: worker em stats a 92% mostra a legenda de stats', () => {
    renderApp('/estudio');
    choose('a.txt');
    const w = current();
    act(() => w.emit({ type: 'progress', jobId: w.jobId, stage: 'stats', percent: 92 }));
    expect(screen.getByText('92%').closest('p')).toHaveTextContent(STAGE_LABELS.stats);
  });
});

describe('arrastar e soltar integrado (Testador, ciclo 2)', () => {
  /** `dataTransfer` mínimo (o jsdom não tem `DataTransfer`): o teste lê o `dropEffect` depois do evento. */
  const transfer = (files: File[] = []) => ({ types: ['Files'], files, items: [], dropEffect: 'move' });

  it('na área de envio: dragover mantém dropEffect=copy e o drop aceita o arquivo', () => {
    renderApp('/estudio');
    const area = zone(); // o texto da área muda durante o arrasto
    const over = transfer();
    expect(fireEvent.dragOver(area, { dataTransfer: over })).toBe(false);
    expect(over.dropEffect).toBe('copy');
    fireEvent.drop(area, { dataTransfer: transfer([new File(['x'], 'solta.txt')]) });
    expect(current().requests).toHaveLength(1);
    expect(progressbar()).toBeInTheDocument();
  });

  it('fora da área: dragover vira dropEffect=none, o drop é bloqueado e nada começa', () => {
    renderApp('/estudio');
    const over = transfer();
    expect(fireEvent.dragOver(document.body, { dataTransfer: over })).toBe(false);
    expect(over.dropEffect).toBe('none');
    expect(fireEvent.drop(document.body, { dataTransfer: transfer([new File(['x'], 'fora.txt')]) })).toBe(
      false,
    );
    expect(ManualWorker.instances).toHaveLength(0);
    expect(input()).toBeInTheDocument();
    expect(window.location.pathname).toBe('/estudio');
  });

  it('fora da área em outra página (ex.: /relatorio) também bloqueia', () => {
    renderApp('/exemplo');
    const over = transfer();
    expect(fireEvent.dragOver(h1(), { dataTransfer: over })).toBe(false);
    expect(over.dropEffect).toBe('none');
  });
});
