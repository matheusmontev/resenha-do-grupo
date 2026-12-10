import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.tsx';
import { decodeReport, encodeReport } from '../../core/share/link.ts';
import type { Report } from '../../core/types.ts';
import { FAVORITE_WORD_LABEL } from '../../core/trophies/index.ts';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { ReportPage } from '../pages/ReportPage.tsx';
import { ShareLink } from './ShareLink.tsx';

/** Relatório só para medir tamanho: `n` pessoas com números pouco compressíveis. */
function hugeReport(n: number): Report {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % 10_000;
  const base = reportGrupo.stats.people[0]!;
  const people = Array.from({ length: n }, (_, i) => ({
    ...base,
    name: `Pessoa ${i} ${rnd()}`,
    messages: rnd(),
    byHour: Array.from({ length: 24 }, rnd),
    byWeekday: Array.from({ length: 7 }, rnd),
  }));
  return { ...reportGrupo, stats: { ...reportGrupo.stats, people, replyPairs: [] } };
}

function renderAt(path: string) {
  window.history.replaceState(null, '', path);
  return render(<App />);
}

const h1 = () => screen.getByRole('heading', { level: 1 });

function mockClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

let logSpies: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  logSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m));
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
  window.history.replaceState(null, '', '/');
});

/** Nada do `#` pode aparecer no console. */
function expectHashNotLogged(hash: string) {
  const piece = hash.replace(/^#/, '').slice(0, 24);
  for (const spy of logSpies) {
    for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toContain(piece);
  }
}

describe('/r#… — resenha recebida por link', () => {
  it('abre o relatório sem arquivo, sem palavras, com aviso e chamada para o Estúdio', async () => {
    const hash = await encodeReport(reportGrupo);
    renderAt(`/r#${hash}`);
    expect(screen.getByRole('status')).toHaveTextContent('Abrindo a resenha');
    expect(
      await screen.findByRole('heading', { level: 1, name: /Churrasco de Domingo/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Resenha compartilhada por link/)).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Resenha compartilhada · Resenha do Grupo'));
    expect(screen.queryByText(FAVORITE_WORD_LABEL)).not.toBeInTheDocument();
    // Sem nuvem de palavras: o link não leva `topWords` (D1).
    expect(screen.queryByRole('heading', { name: 'Palavras mais usadas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /Palavras mais usadas/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Criar minha resenha' })).toHaveAttribute('href', '/estudio');
    // O # continua no endereço (não é apagado nem reescrito).
    expect(window.location.hash).toBe(`#${hash}`);
    expectHashNotLogged(hash);
  });

  it('dupla', async () => {
    renderAt(`/r#${await encodeReport(reportDupla)}`);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Larissa');
  });

  it.each([
    ['sem #', '/r', /não traz nenhuma resenha/],
    ['# vazio', '/r#', /não traz nenhuma resenha/],
    ['lixo', '/r#isso-nao-e-um-link', /incompleto ou corrompido/],
    ['versão desconhecida', '/r#v9.AAAA', /outra versão/],
  ])('link ruim (%s) mostra erro claro com link para o Estúdio', async (_label, path, message) => {
    renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: 'Este link não abriu' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    await waitFor(() => expect(document.title).toBe('Link não abriu · Resenha do Grupo'));
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Criar uma resenha' })).toHaveAttribute('href', '/estudio');
    expectHashNotLogged(path.slice(2));
  });

  it('link truncado mostra erro', async () => {
    const hash = await encodeReport(reportGrupo);
    renderAt(`/r#${hash.slice(0, Math.floor(hash.length / 2))}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Este link não abriu' })).toBeInTheDocument();
    expectHashNotLogged(hash);
  });

  it('trocar o # na mesma página abre o outro relatório', async () => {
    renderAt(`/r#${await encodeReport(reportGrupo)}`);
    await screen.findByRole('heading', { level: 1, name: /Churrasco/ });
    const next = await encodeReport(reportDupla);
    act(() => {
      window.history.replaceState(null, '', `/r#${next}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await waitFor(() => expect(h1()).toHaveTextContent('Larissa'));
  });

  it('o link de erro leva ao Estúdio', async () => {
    renderAt('/r#quebrado');
    await screen.findByRole('heading', { level: 1, name: 'Este link não abriu' });
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: 'Criar uma resenha' }));
    expect(window.location.pathname).toBe('/estudio');
  });
});

describe('"Copiar link" no /relatorio', () => {
  it('avisa sobre os nomes antes, copia e o link copiado abre a mesma resenha', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    mockClipboard(writeText);
    const origin = render(<ReportPage report={reportDupla} />);

    fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByText(/os nomes das pessoas aparecem no link/i)).toBeInTheDocument();

    // Cancelar volta ao começo sem copiar.
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(writeText).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));

    fireEvent.click(screen.getByRole('button', { name: 'Entendi, copiar link' }));
    expect(await screen.findByText('Link copiado! É só colar na conversa.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledTimes(1);
    const url = new URL(writeText.mock.calls[0]![0]);
    expect(url.origin).toBe(window.location.origin);
    expect(url.pathname).toBe('/r');
    expect(url.hash).toMatch(/^#v1\.[A-Za-z0-9_-]+$/);
    expect(url.search).toBe('');

    // O conteúdo do link é exatamente o relatório copiado (sem palavras).
    const decoded = await decodeReport(url.hash);
    expect(decoded.stats).toEqual({
      ...reportDupla.stats,
      topWords: [],
      people: reportDupla.stats.people.map((p) => ({ ...p, topWords: [] })),
    });

    // E abre a resenha no app de quem recebe (a página de origem sai da tela antes).
    origin.unmount();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    window.history.replaceState(null, '', `${url.pathname}${url.hash}`);
    render(<App />);
    await screen.findByText(/Resenha compartilhada por link/);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(h1()).toHaveTextContent(reportDupla.stats.title!);
    for (const person of reportDupla.stats.people) {
      expect(screen.getAllByText(person.name, { exact: false }).length).toBeGreaterThan(0);
    }
  });

  it('sem navigator.clipboard mostra o link num campo para copiar à mão', async () => {
    render(<ReportPage report={reportGrupo} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));
    fireEvent.click(screen.getByRole('button', { name: 'Entendi, copiar link' }));
    expect(await screen.findByText(/Não deu para copiar sozinho/)).toBeInTheDocument();
    const field = screen.getByRole('textbox', { name: 'Link da resenha' });
    expect((field as HTMLTextAreaElement).value).toMatch(/\/r#v1\./);
  });

  it('clipboard recusado (permissão) também cai no campo', async () => {
    mockClipboard(() => Promise.reject(new DOMException('negado', 'NotAllowedError')));
    render(<ReportPage report={reportGrupo} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));
    fireEvent.click(screen.getByRole('button', { name: 'Entendi, copiar link' }));
    expect(await screen.findByRole('textbox', { name: 'Link da resenha' })).toBeInTheDocument();
  });

  it('resenha grande demais para o link: erro claro sugerindo os cards, sem copiar', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    mockClipboard(writeText);
    render(<ShareLink report={hugeReport(2_000)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));
    fireEvent.click(screen.getByRole('button', { name: 'Entendi, copiar link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/dados demais para caber num link.*cards/);
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByText(/Link copiado/)).not.toBeInTheDocument();
  });

  it('relatório que a rota /r recusaria não é copiado', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    mockClipboard(writeText);
    const broken = structuredClone(reportGrupo);
    broken.stats.totals.messages += 1;
    render(<ShareLink report={broken} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));
    fireEvent.click(screen.getByRole('button', { name: 'Entendi, copiar link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/cards de imagem/);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('sem relatório não há botão', () => {
    render(<ReportPage report={null} />);
    expect(screen.queryByRole('button', { name: 'Copiar link' })).not.toBeInTheDocument();
  });
});
