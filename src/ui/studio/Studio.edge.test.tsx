import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { RECEIVING_DELAY_MS } from './Dropzone.tsx';
import { Studio, type StudioProps, type StudioStatus } from './Studio.tsx';
import { LARGE_FILE_BYTES, MAX_FILE_BYTES } from './validateFile.ts';

function renderStudio(props: Partial<StudioProps> = {}) {
  const handlers = { onFile: vi.fn(), onCancel: vi.fn(), onRetry: vi.fn() };
  const utils = render(<Studio status="idle" progress={0} {...handlers} {...props} />);
  return { ...handlers, ...utils };
}

const fileInput = () => screen.getByLabelText('Escolher o arquivo da conversa');
const makeFile = (name: string, size?: number) => {
  const f = new File(['conteúdo'], name, { type: 'text/plain' });
  if (size !== undefined) Object.defineProperty(f, 'size', { value: size });
  return f;
};

describe('Studio: casos extras (testador)', () => {
  it('dropzone por teclado: o input está na ordem de Tab e o rótulo inteiro aciona o input', () => {
    renderStudio();
    const input = fileInput() as HTMLInputElement;
    // Enter/Espaço num <input type="file"> focado abre o seletor nativo (jsdom não simula o diálogo);
    // o que dá para garantir aqui é que ele é focável e não está escondido de teclado/leitor.
    expect(input.tabIndex).toBe(0);
    expect(input).not.toBeDisabled();
    expect(input).not.toHaveAttribute('hidden');
    expect(input).not.toHaveAttribute('aria-hidden');
    const onClick = vi.fn();
    input.addEventListener('click', onClick);
    fireEvent.click(screen.getByText('Solte aqui o arquivo da conversa').closest('label')!);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it.each(['CONVERSA.TXT', 'Chat.Zip', 'WhatsApp Chat - Grupo.zip'])('aceita %s pelo seletor', (name) => {
    const { onFile } = renderStudio();
    const f = makeFile(name);
    fireEvent.change(fileInput(), { target: { files: [f] } });
    expect(onFile).toHaveBeenCalledWith(f);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each(['relatorio.pdf', 'conversa.txt.pdf', 'conversa.rar'])('recusa %s com alerta', (name) => {
    const { onFile } = renderStudio();
    fireEvent.change(fileInput(), { target: { files: [makeFile(name)] } });
    expect(onFile).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(`"${name}" não é uma exportação do WhatsApp`);
    expect(fileInput()).toHaveAccessibleDescription(/não é uma exportação/);
  });

  it('acima de 1 GB é recusado com o tamanho na mensagem, sem pedir confirmação', () => {
    const { onFile } = renderStudio();
    fireEvent.change(fileInput(), { target: { files: [makeFile('grande.zip', MAX_FILE_BYTES + 1)] } });
    expect(onFile).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('"grande.zip" tem 1 GB, acima do limite de 1 GB');
  });

  it('100 MB exatos passam direto, sem confirmação', () => {
    const { onFile } = renderStudio();
    const ok = makeFile('limite.zip', LARGE_FILE_BYTES);
    fireEvent.change(fileInput(), { target: { files: [ok] } });
    expect(onFile).toHaveBeenCalledWith(ok);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  describe('arquivo acima de 100 MB: confirmação', () => {
    const big = () => makeFile('exportacao-com-midia', LARGE_FILE_BYTES + 1);

    it('mostra o aviso com nome e tamanho e só envia depois de "Continuar mesmo assim"', () => {
      const { onFile } = renderStudio();
      const file = big();
      fireEvent.change(fileInput(), { target: { files: [file] } });
      expect(onFile).not.toHaveBeenCalled();
      const dialog = screen.getByRole('alertdialog', { name: /Arquivo pesadão/ });
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog).toHaveAccessibleDescription(/“exportacao-com-midia” tem 100 MB, mais de 100 MB/);
      expect(dialog).toHaveAccessibleDescription(/pode ficar lento ou até travar/);
      expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
      fireEvent.click(screen.getByRole('button', { name: 'Continuar mesmo assim' }));
      expect(onFile).toHaveBeenCalledTimes(1);
      expect(onFile).toHaveBeenCalledWith(file);
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('também pede confirmação ao arrastar e soltar', () => {
      const { onFile } = renderStudio();
      const zone = screen.getByText('Solte aqui o arquivo da conversa').closest('label')!;
      fireEvent.drop(zone, { dataTransfer: { files: [big()] } });
      expect(onFile).not.toHaveBeenCalled();
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    });

    it.each([
      ['botão Cancelar', () => fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))],
      ['tecla Esc', () => fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' })],
      ['clique fora', () => fireEvent.click(screen.getByRole('alertdialog').parentElement!)],
    ])('%s cancela sem enviar e devolve o foco ao seletor', (_label, cancel) => {
      const { onFile } = renderStudio();
      fireEvent.change(fileInput(), { target: { files: [big()] } });
      cancel();
      expect(onFile).not.toHaveBeenCalled();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(fileInput()).toHaveFocus();
    });

    it('clique dentro do aviso não cancela', () => {
      renderStudio();
      fireEvent.change(fileInput(), { target: { files: [big()] } });
      fireEvent.click(screen.getByRole('alertdialog'));
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    });

    it('Tab e Shift+Tab ficam presos entre os dois botões', () => {
      renderStudio();
      fireEvent.change(fileInput(), { target: { files: [big()] } });
      const dialog = screen.getByRole('alertdialog');
      const cancel = screen.getByRole('button', { name: 'Cancelar' });
      const go = screen.getByRole('button', { name: 'Continuar mesmo assim' });
      fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
      expect(go).toHaveFocus();
      fireEvent.keyDown(dialog, { key: 'Tab' });
      expect(cancel).toHaveFocus();
    });
  });

  it('dois arquivos pelo seletor: recusa e não chama onFile', () => {
    const { onFile } = renderStudio();
    fireEvent.change(fileInput(), { target: { files: [makeFile('a.txt'), makeFile('b.zip')] } });
    expect(onFile).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Solte um arquivo só');
  });

  it('arquivo vazio pelo arrastar e soltar: recusa', () => {
    const { onFile } = renderStudio();
    const zone = screen.getByText('Solte aqui o arquivo da conversa').closest('label')!;
    fireEvent.drop(zone, { dataTransfer: { files: [makeFile('vazio.txt', 0)] } });
    expect(onFile).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('está vazio');
  });

  it.each([
    [0, '0%', 'Abrindo o arquivo…'],
    [50, '50%', 'Lendo mensagem por mensagem…'],
    [100, '100%', 'Montando a resenha…'],
    [-5, '0%', 'Abrindo o arquivo…'],
    [Number.NaN, '0%', 'Abrindo o arquivo…'],
  ])('processando com progresso %s → %s', (progress, pct, stage) => {
    renderStudio({ status: 'processing', progress });
    const bar = screen.getByRole('progressbar', { name: 'Progresso da leitura' });
    expect(bar).toHaveAttribute('aria-valuenow', pct.replace('%', ''));
    expect(bar).toHaveAttribute('aria-valuetext', pct);
    expect(screen.getByText(stage, { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('idle não mostra barra, alerta nem botões de cancelar/tentar', () => {
    renderStudio();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('erro esconde o dropzone, foca o painel e "Tentar de novo" chama onRetry uma vez', () => {
    const { onRetry, onCancel, onFile } = renderStudio({ status: 'error', error: 'Falhou.' });
    expect(screen.queryByLabelText('Escolher o arquivo da conversa')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Não deu para ler esse arquivo' }).parentElement,
    ).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onFile).not.toHaveBeenCalled();
  });

  it('fluxo controlado completo: idle → processing → cancelar → idle → erro → tentar de novo → idle', () => {
    function Harness() {
      const [status, setStatus] = useState<StudioStatus>('idle');
      return (
        <Studio
          status={status}
          progress={50}
          error={status === 'error' ? 'Não parece uma conversa.' : null}
          onFile={() => setStatus('processing')}
          onCancel={() => setStatus('error')}
          onRetry={() => setStatus('idle')}
        />
      );
    }
    render(<Harness />);
    fireEvent.change(fileInput(), { target: { files: [makeFile('c.txt')] } });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Não parece uma conversa.');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    // De volta ao idle, o dropzone reaparece sem o erro antigo.
    expect(fileInput()).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ao voltar para idle depois do erro, o foco não se perde no <body> (a11y)', () => {
    const props = { onFile: vi.fn(), onCancel: vi.fn(), onRetry: vi.fn(), progress: 0 };
    const { rerender } = render(<Studio status="error" error="x" {...props} />);
    screen.getByRole('button', { name: 'Tentar de novo' }).focus();
    rerender(<Studio status="idle" {...props} />);
    expect(document.activeElement).not.toBe(document.body);
  });
});

describe('Studio: arquivo demorando a chegar depois do seletor (ex.: baixando do Google Drive)', () => {
  const receiving = () => screen.queryByText('Recebendo o arquivo…');
  function openPickerAndReturn() {
    fireEvent.click(fileInput());
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
  }

  it('mostra "Recebendo o arquivo…" se o arquivo não chega logo, e some quando ele chega', () => {
    vi.useFakeTimers();
    try {
      const { onFile } = renderStudio();
      openPickerAndReturn();
      act(() => vi.advanceTimersByTime(RECEIVING_DELAY_MS - 1));
      expect(receiving()).not.toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByRole('status')).toHaveTextContent('Recebendo o arquivo…');
      expect(screen.getByRole('status')).toHaveTextContent('Google Drive');
      const f = makeFile('conversa.zip');
      fireEvent.change(fileInput(), { target: { files: [f] } });
      expect(receiving()).not.toBeInTheDocument();
      expect(onFile).toHaveBeenCalledWith(f);
    } finally {
      vi.useRealTimers();
    }
  });

  it('arquivo grande que demora: o aviso dá lugar à confirmação', () => {
    vi.useFakeTimers();
    try {
      renderStudio();
      openPickerAndReturn();
      act(() => vi.advanceTimersByTime(RECEIVING_DELAY_MS));
      fireEvent.change(fileInput(), { target: { files: [makeFile('exportacao', LARGE_FILE_BYTES + 1)] } });
      expect(receiving()).not.toBeInTheDocument();
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('arquivo que chega na hora: o aviso nem aparece', () => {
    vi.useFakeTimers();
    try {
      renderStudio();
      openPickerAndReturn();
      fireEvent.change(fileInput(), { target: { files: [makeFile('conversa.txt')] } });
      act(() => vi.advanceTimersByTime(RECEIVING_DELAY_MS * 2));
      expect(receiving()).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('seletor fechado sem arquivo (evento cancel): nada aparece', () => {
    vi.useFakeTimers();
    try {
      renderStudio();
      openPickerAndReturn();
      fireEvent(fileInput(), new Event('cancel'));
      act(() => vi.advanceTimersByTime(RECEIVING_DELAY_MS * 2));
      expect(receiving()).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('voltar à janela sem ter aberto o seletor: nada aparece', () => {
    vi.useFakeTimers();
    try {
      renderStudio();
      act(() => {
        window.dispatchEvent(new Event('focus'));
        vi.advanceTimersByTime(RECEIVING_DELAY_MS * 2);
      });
      expect(receiving()).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('"Não escolhi nenhum arquivo" esconde o aviso', () => {
    vi.useFakeTimers();
    try {
      renderStudio();
      openPickerAndReturn();
      act(() => vi.advanceTimersByTime(RECEIVING_DELAY_MS));
      fireEvent.click(screen.getByRole('button', { name: 'Não escolhi nenhum arquivo' }));
      expect(receiving()).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
