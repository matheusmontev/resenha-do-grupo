import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Studio, type StudioProps } from './Studio.tsx';
import { checkFile, MAX_FILE_BYTES } from './validateFile.ts';

function renderStudio(props: Partial<StudioProps> = {}) {
  const handlers = { onFile: vi.fn(), onCancel: vi.fn(), onRetry: vi.fn() };
  render(<Studio status="idle" progress={0} {...handlers} {...props} />);
  return handlers;
}

const fileInput = () => screen.getByLabelText('Escolher o arquivo da conversa');
const makeFile = (name: string, content = 'conteúdo') => new File([content], name, { type: 'text/plain' });

describe('checkFile', () => {
  it('aceita .txt e .zip, sem diferenciar maiúsculas', () => {
    expect(checkFile({ name: 'Conversa do WhatsApp com Grupo.txt', size: 10 })).toEqual({
      ok: true,
      large: false,
    });
    expect(checkFile({ name: 'WhatsApp Chat - Grupo.ZIP', size: 10 })).toEqual({ ok: true, large: false });
  });

  it('recusa outras extensões, arquivo vazio e arquivo grande demais', () => {
    expect(checkFile({ name: 'foto.jpg', size: 10 }).ok).toBe(false);
    expect(checkFile({ name: 'semextensao', size: 10 }).ok).toBe(true);
    expect(checkFile({ name: 'conversa.txt.pdf', size: 10 }).ok).toBe(false);
    expect(checkFile({ name: 'vazio.txt', size: 0 })).toMatchObject({
      ok: false,
      message: expect.stringMatching(/vazio/),
    });
    expect(checkFile({ name: 'enorme.zip', size: MAX_FILE_BYTES + 1 })).toMatchObject({
      ok: false,
      message: expect.stringMatching(/Sem mídia/),
    });
    expect(checkFile({ name: 'limite.zip', size: MAX_FILE_BYTES })).toEqual({ ok: true, large: true });
  });
});

describe('Studio: idle', () => {
  it('a área de envio é um input de arquivo focável por teclado, com accept .txt/.zip', () => {
    renderStudio();
    const input = fileInput();
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('accept', expect.stringContaining('.txt'));
    expect(input).toHaveAttribute('accept', expect.stringContaining('.zip'));
    input.focus();
    expect(input).toHaveFocus();
    expect(screen.getByText('Escolher conversa')).toBeInTheDocument();
  });

  it.each(['conversa.txt', 'WhatsApp Chat - Churrasco.zip'])('aceita %s pelo seletor', (name) => {
    const { onFile } = renderStudio();
    const file = makeFile(name);
    fireEvent.change(fileInput(), { target: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('recusa outra extensão com mensagem clara e não chama onFile', () => {
    const { onFile } = renderStudio();
    fireEvent.change(fileInput(), { target: { files: [makeFile('foto.png')] } });
    expect(onFile).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('"foto.png" não é uma exportação do WhatsApp');
    expect(fileInput()).toHaveAttribute('aria-invalid', 'true');
  });

  it('recusa arquivo acima do limite', () => {
    const { onFile } = renderStudio();
    const big = makeFile('grande.zip');
    Object.defineProperty(big, 'size', { value: MAX_FILE_BYTES + 1 });
    fireEvent.change(fileInput(), { target: { files: [big] } });
    expect(onFile).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('acima do limite de 1 GB');
  });

  it('aceita arquivo solto (arrastar e soltar) e recusa mais de um', () => {
    const { onFile } = renderStudio();
    const zone = screen.getByText('Escolher conversa').closest('label')!;
    fireEvent.dragOver(zone, { dataTransfer: { files: [], dropEffect: 'none' } });
    expect(zone).toHaveAttribute('data-dragging');
    expect(screen.getByText('Pode soltar!')).toBeInTheDocument();

    fireEvent.drop(zone, { dataTransfer: { files: [makeFile('a.txt'), makeFile('b.txt')] } });
    expect(onFile).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Solte um arquivo só');

    const file = makeFile('conversa.txt');
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(zone).not.toHaveAttribute('data-dragging');
  });
});

describe('Studio: processando', () => {
  it('mostra barra de progresso acessível e cancela', () => {
    const { onCancel } = renderStudio({ status: 'processing', progress: 42.4, fileName: 'conversa.txt' });
    const bar = screen.getByRole('progressbar', { name: 'Progresso da leitura' });
    expect(bar).toHaveAttribute('aria-valuenow', '42');
    expect(screen.getByText('conversa.txt')).toBeInTheDocument();
    expect(screen.queryByLabelText('Escolher o arquivo da conversa')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('limita o progresso entre 0 e 100', () => {
    renderStudio({ status: 'processing', progress: 180 });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('leva o foco para o painel', () => {
    renderStudio({ status: 'processing', progress: 0 });
    expect(screen.getByRole('heading', { name: 'Montando a resenha' }).parentElement).toHaveFocus();
  });
});

describe('Studio: erro', () => {
  it('mostra a mensagem e "Tentar de novo"', () => {
    const { onRetry } = renderStudio({
      status: 'error',
      error: 'Esse arquivo não parece uma conversa do WhatsApp.',
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Esse arquivo não parece uma conversa do WhatsApp.');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('sem mensagem, usa um texto padrão', () => {
    renderStudio({ status: 'error', error: null });
    expect(screen.getByRole('alert')).toHaveTextContent(/Algo deu errado/);
  });
});

describe('Guia de exportação', () => {
  it('a pessoa escolhe o celular antes de ver os passos, e pode trocar', () => {
    renderStudio();
    const iphone = screen.getByRole('button', { name: 'iPhone' });
    const android = screen.getByRole('button', { name: 'Android' });
    expect(iphone).toHaveAttribute('aria-pressed', 'false');
    expect(android).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('region', { name: /Passo a passo/ })).not.toBeInTheDocument();

    fireEvent.click(iphone);
    expect(iphone).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('region', { name: 'Passo a passo no iPhone' })).toHaveTextContent(
      'Salvar em Arquivos',
    );

    fireEvent.click(android);
    expect(android).toHaveAttribute('aria-pressed', 'true');
    expect(iphone).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('region', { name: 'Passo a passo no Android' })).toHaveTextContent(
      'três pontinhos',
    );
  });

  it('"Veja como exportar", perto do seletor, leva o foco ao guia', () => {
    renderStudio();
    fireEvent.click(screen.getByRole('button', { name: 'Ainda não tem o arquivo? Veja como exportar' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Como exportar a conversa' })).toHaveFocus();
  });
});
