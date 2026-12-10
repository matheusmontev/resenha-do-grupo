import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.tsx';
import { PARSE_ERROR_MESSAGES } from '../../core/parser/errors.ts';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { MAX_FILE_BYTES as WORKER_MAX_FILE_BYTES, PROCESS_ERROR_MESSAGES } from '../../worker/protocol.ts';
import { processExport } from '../../worker/pipeline.ts';
import { FIXTURES, namedBlob, spyOnNetwork, zipBytes, type NetworkSpy } from '../../worker/test-helpers.ts';
import { navigate } from '../router/router.ts';
import { MAX_FILE_BYTES } from '../studio/validateFile.ts';
import { InlineWorker, ManualWorker } from '../testing/fakeWorkers.ts';

const h1 = () => screen.getByRole('heading', { level: 1 });
const input = () => screen.getByLabelText('Escolher o arquivo da conversa');
const progressbar = () => screen.getByRole('progressbar', { name: 'Progresso da leitura' });

function renderApp(path: string, createWorker: () => InlineWorker | ManualWorker) {
  window.history.replaceState(null, '', path);
  return render(<App createWorker={createWorker} />);
}

function choose(parts: BlobPart[], name: string, size?: number) {
  const file = new File(parts, name);
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
  fireEvent.change(input(), { target: { files: [file] } });
}

function current(): ManualWorker {
  const worker = ManualWorker.instances.at(-1);
  if (!worker) throw new Error('nenhum worker criado');
  return worker;
}

let network: NetworkSpy;

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  ManualWorker.instances = [];
  network = spyOnNetwork();
});

afterEach(() => {
  network.restore();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('Estúdio → worker (pipeline real) → /relatorio', () => {
  it.each([
    ['android-grupo.txt', FIXTURES.androidGrupo],
    ['dupla-iphone.txt', FIXTURES.duplaIphone],
  ])('%s vira o relatório real, sem nenhuma requisição de rede', async (name, text) => {
    renderApp('/estudio', () => new InlineWorker());
    choose([text], name);
    expect(progressbar()).toBeInTheDocument();
    expect(screen.getByText(name)).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/relatorio'));
    // A tela mostra o relatório do pipeline real (não um mock): título e pessoas da fixture.
    const { report } = await processExport(namedBlob([text], name));
    if (report.stats.title) expect(h1()).toHaveTextContent(report.stats.title);
    for (const person of report.stats.people) {
      expect(screen.getAllByText(person.name, { exact: false }).length).toBeGreaterThan(0);
    }
    expect(document.title).toBe('Sua resenha · Resenha do Grupo');
    expect(screen.getByRole('link', { name: 'Criar outra resenha' })).toHaveAttribute('href', '/estudio');
    expect(network.calls).toEqual([]);
  });

  it('processa ZIP sem extensao com midia e mostra progresso', async () => {
    renderApp('/estudio', () => new InlineWorker());
    const bytes = await zipBytes({
      '_chat.txt': FIXTURES.iphoneGrupo,
      'foto.jpg': 'synthetic media',
      'audio.opus': 'synthetic audio',
    });
    choose([bytes.slice().buffer], 'Conversa do WhatsApp com Grupo de Teste');
    expect(progressbar()).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/relatorio'));
    expect(network.calls).toEqual([]);
  });

  it('lê o .zip do iPhone', async () => {
    renderApp('/estudio', () => new InlineWorker());
    const bytes = await zipBytes({ '_chat.txt': FIXTURES.iphoneGrupo });
    choose([bytes.slice().buffer], 'WhatsApp Chat - Vôlei de Quinta.zip');
    await waitFor(() => expect(window.location.pathname).toBe('/relatorio'));
    expect(network.calls).toEqual([]);
  });

  it('voltar do relatório ao Estúdio oferece rever a resenha', async () => {
    renderApp('/estudio', () => new InlineWorker());
    choose([FIXTURES.duplaAndroid], 'dupla.txt');
    await waitFor(() => expect(window.location.pathname).toBe('/relatorio'));
    act(() => navigate('/estudio'));
    expect(screen.getByRole('heading', { name: 'Sua resenha está pronta' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Ver a resenha' }));
    expect(window.location.pathname).toBe('/relatorio');
    expect(h1()).not.toHaveTextContent('Nenhuma resenha');
  });
});

describe('erros claros no Estúdio', () => {
  const alert = () => screen.getByRole('alert');

  it.each([
    ['arquivo vazio (só espaços)', ['  \n \n'], 'vazia.txt', PARSE_ERROR_MESSAGES.empty],
    ['formato não suportado', [FIXTURES.naoEConversa], 'notas.txt', PARSE_ERROR_MESSAGES.unsupported_format],
    ['idioma não suportado', [FIXTURES.inglesAndroid], 'chat.txt', PARSE_ERROR_MESSAGES.unsupported_language],
    ['menos de 2 participantes', [FIXTURES.umaPessoa], 'solo.txt', PARSE_ERROR_MESSAGES.too_few_participants],
  ])('%s → mensagem do parser, e "Tentar de novo" volta ao início', async (_label, parts, name, message) => {
    renderApp('/estudio', () => new InlineWorker());
    choose(parts, name);
    await waitFor(() => expect(alert()).toHaveTextContent(message));
    expect(screen.getByRole('heading', { name: 'Não deu para ler esse arquivo' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/estudio');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(input()).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(network.calls).toEqual([]);
  });

  it('zip sem .txt → mensagem do parser', async () => {
    renderApp('/estudio', () => new InlineWorker());
    const bytes = await zipBytes({ 'foto.jpg': 'não é texto' });
    choose([bytes.slice().buffer], 'conversa.zip');
    await waitFor(() => expect(alert()).toHaveTextContent(PARSE_ERROR_MESSAGES.zip_without_txt));
  });

  it('arquivo de 0 byte é recusado pelo Estúdio antes do worker', () => {
    const createWorker = vi.fn(() => new ManualWorker());
    renderApp('/estudio', createWorker);
    choose([], 'vazia.txt');
    expect(alert()).toHaveTextContent('está vazio');
    expect(createWorker).not.toHaveBeenCalled();
  });

  it('arquivo grande demais: recusado pelo Estúdio (acima de 1 GB) sem criar worker', () => {
    const createWorker = vi.fn(() => new ManualWorker());
    renderApp('/estudio', createWorker);
    choose(['x'], 'enorme.zip', MAX_FILE_BYTES + 1);
    expect(alert()).toHaveTextContent('acima do limite');
    expect(createWorker).not.toHaveBeenCalled();
  });

  it('arquivo grande demais depois de descompactar: mensagem too_large do worker', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.zip');
    const worker = current();
    act(() =>
      worker.emit({
        type: 'error',
        jobId: worker.jobId,
        error: { code: 'too_large', message: PARSE_ERROR_MESSAGES.too_large },
      }),
    );
    expect(alert()).toHaveTextContent(PARSE_ERROR_MESSAGES.too_large);
    expect(worker.terminated).toBe(true);
  });

  it('o limite do worker é o mesmo do Estúdio', () => {
    expect(WORKER_MAX_FILE_BYTES).toBe(MAX_FILE_BYTES);
  });

  it('o navegador não consegue criar o worker → mensagem worker_failed', () => {
    renderApp('/estudio', () => {
      throw new ReferenceError('Worker is not defined');
    });
    choose(['x'], 'conversa.txt');
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_failed);
  });

  it('o worker cai (erro ao carregar o script) → mensagem worker_failed e worker encerrado', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    act(() => current().crash());
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.worker_failed);
    expect(current().terminated).toBe(true);
  });

  it('error com mensagem vazia está fora do contrato → invalid_response na hora', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    act(() =>
      worker.emit({ type: 'error', jobId: worker.jobId, error: { code: 'unexpected', message: ' ' } }),
    );
    expect(alert()).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
  });
});

describe('progresso, cancelamento e mensagens antigas', () => {
  it('mostra o progresso do worker; progresso acima de 99 é resposta inválida', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    expect(worker.requests).toEqual([{ type: 'start', jobId: worker.jobId, file: expect.any(File) }]);
    expect(progressbar()).toHaveAttribute('aria-valuenow', '0');
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'parsing', percent: 42 }));
    expect(progressbar()).toHaveAttribute('aria-valuenow', '42');
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'stats', percent: 99 }));
    expect(progressbar()).toHaveAttribute('aria-valuenow', '99');
    // 100% só com o `done`: um progresso acima de 99 é resposta fora do contrato (ciclo 3), não é limitado.
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'stats', percent: 180 }));
    expect(screen.getByRole('alert')).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
    expect(worker.terminated).toBe(true);
  });

  it('trava o "puxar para atualizar" só enquanto há leitura em andamento', () => {
    renderApp('/estudio', () => new ManualWorker());
    const locked = () => document.documentElement.classList.contains('keeps-memory');
    expect(locked()).toBe(false);
    choose(['x'], 'conversa.txt');
    expect(locked()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(locked()).toBe(false);
  });

  it('cancelar encerra o worker e volta ao início; respostas atrasadas são ignoradas', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    const jobId = worker.jobId;
    // Guarda o handler antes de cancelar: chamá-lo depois exercita o filtro de job (não só o handler nulo).
    const handler = worker.onmessage;
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(worker.terminated).toBe(true);
    expect(worker.onmessage).toBeNull();
    expect(input()).toBeInTheDocument();
    act(() =>
      handler?.(
        new MessageEvent('message', { data: { type: 'done', jobId, report: reportGrupo, warnings: [] } }),
      ),
    );
    act(() =>
      handler?.(
        new MessageEvent('message', { data: { type: 'progress', jobId, stage: 'stats', percent: 80 } }),
      ),
    );
    expect(window.location.pathname).toBe('/estudio');
    expect(input()).toBeInTheDocument();
  });

  it('recomeçar com outro arquivo descarta o processamento anterior', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'primeira.txt');
    const first = current();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    choose(['y'], 'segunda.txt');
    const second = current();
    expect(second).not.toBe(first);
    expect(second.jobId).not.toBe(first.jobId);
    first.terminated = false;
    act(() => first.emit({ type: 'done', jobId: first.jobId, report: reportGrupo, warnings: [] }));
    expect(window.location.pathname).toBe('/estudio');
    expect(screen.getByText('segunda.txt')).toBeInTheDocument();
    act(() => second.emit({ type: 'done', jobId: second.jobId, report: reportDupla, warnings: [] }));
    expect(window.location.pathname).toBe('/relatorio');
    expect(h1()).toHaveTextContent(reportDupla.stats.title ?? '');
  });

  it('ignora mensagens com outro jobId ou fora do formato', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    act(() => worker.emit({ type: 'done', jobId: worker.jobId + 1, report: reportGrupo, warnings: [] }));
    act(() => worker.deliver({ type: 'done', report: reportGrupo, warnings: [] }));
    act(() => worker.deliver('done'));
    expect(window.location.pathname).toBe('/estudio');
    expect(progressbar()).toHaveAttribute('aria-valuenow', '0');
    // Do job atual mas fora do contrato: não é ignorada, encerra o job com erro na hora (ciclo 2).
    act(() => worker.deliver({ type: 'progress', jobId: worker.jobId, stage: 'x', percent: 50 }));
    expect(screen.getByRole('alert')).toHaveTextContent(PROCESS_ERROR_MESSAGES.invalid_response);
    expect(worker.terminated).toBe(true);
  });

  it('desmontar o app durante o processamento encerra o worker', () => {
    const { unmount } = renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    const error = vi.spyOn(console, 'error');
    unmount();
    expect(worker.terminated).toBe(true);
    worker.terminated = false;
    worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'parsing', percent: 50 });
    expect(error).not.toHaveBeenCalled();
  });
});

describe('U2: o processamento continua entre rotas', () => {
  it('sair do Estúdio não cancela; ao voltar, mostra o progresso atual', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'parsing', percent: 30 }));
    act(() => navigate('/exemplo'));
    expect(worker.terminated).toBe(false);
    act(() => worker.emit({ type: 'progress', jobId: worker.jobId, stage: 'stats', percent: 80 }));
    act(() => navigate('/estudio'));
    expect(progressbar()).toHaveAttribute('aria-valuenow', '80');
    expect(screen.getByText('conversa.txt')).toBeInTheDocument();
  });

  it('terminar fora do Estúdio não muda a página; o Estúdio avisa que a resenha está pronta', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    act(() => navigate('/exemplo'));
    act(() => worker.emit({ type: 'done', jobId: worker.jobId, report: reportGrupo, warnings: [] }));
    expect(window.location.pathname).toBe('/exemplo');
    expect(worker.terminated).toBe(true);
    act(() => navigate('/estudio'));
    const notice = screen.getByRole('heading', { name: 'Sua resenha está pronta' }).closest('section');
    expect(notice).not.toBeNull();
    expect(within(notice as HTMLElement).getByText(reportGrupo.stats.title ?? '')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Ver a resenha' }));
    expect(h1()).toHaveTextContent(reportGrupo.stats.title ?? '');
  });

  it('erro fora do Estúdio aparece ao voltar', () => {
    renderApp('/estudio', () => new ManualWorker());
    choose(['x'], 'conversa.txt');
    const worker = current();
    act(() => navigate('/'));
    act(() =>
      worker.emit({
        type: 'error',
        jobId: worker.jobId,
        error: { code: 'empty', message: PARSE_ERROR_MESSAGES.empty },
      }),
    );
    act(() => navigate('/estudio'));
    expect(screen.getByRole('alert')).toHaveTextContent(PARSE_ERROR_MESSAGES.empty);
  });
});

describe('/relatorio sem relatório em memória', () => {
  it('mostra aviso com link para o Estúdio (recarregou ou abriu direto)', () => {
    renderApp('/relatorio', () => new ManualWorker());
    expect(h1()).toHaveTextContent('Nenhuma resenha aberta');
    expect(document.title).toBe('Nenhuma resenha aberta · Resenha do Grupo');
    const main = screen.getByRole('main');
    fireEvent.click(within(main).getByRole('link', { name: 'Criar resenha' }));
    expect(window.location.pathname).toBe('/estudio');
    expect(h1()).toHaveTextContent('Criar resenha');
  });

  it('o relatório não vai para o localStorage nem para o sessionStorage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderApp('/estudio', () => new InlineWorker());
    choose([FIXTURES.androidGrupo], 'grupo.txt');
    await waitFor(() => expect(window.location.pathname).toBe('/relatorio'));
    expect(setItem).not.toHaveBeenCalled();
  });
});
