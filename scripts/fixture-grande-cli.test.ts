import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runCli } from './fixture-grande-cli.ts';

let dir: string;
let logs: string[];
let errors: string[];
const io = { log: (m: string) => logs.push(m), error: (m: string) => errors.push(m) };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'resenha-fixture-'));
  logs = [];
  errors = [];
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('gerar:fixture-grande', () => {
  it('grava a conversa sintética num arquivo novo', () => {
    const out = join(dir, 'nova.local.txt');
    expect(runCli(['50', out], io)).toBe(0);
    expect(readFileSync(out, 'utf8').split('\n').length).toBeGreaterThanOrEqual(50);
    expect(logs[0]).toContain('50 mensagens');
    expect(errors).toEqual([]);
  });

  it('não sobrescreve arquivo existente: falha com mensagem clara e preserva o conteúdo', () => {
    const out = join(dir, 'existente.local.txt');
    writeFileSync(out, 'MARCADOR SINTÉTICO — não apagar');
    expect(runCli(['50', out], io)).toBe(1);
    expect(readFileSync(out, 'utf8')).toBe('MARCADOR SINTÉTICO — não apagar');
    expect(errors[0]).toContain('já existe e não foi alterado');
    expect(logs).toEqual([]);
  });

  it.each([['abc'], ['1'], ['2.5']])('recusa número de mensagens inválido (%s)', (count) => {
    expect(runCli([count, join(dir, 'x.local.txt')], io)).toBe(1);
    expect(errors[0]).toContain('Número de mensagens inválido');
  });

  it('recusa saída que não termina em .local.txt (ficaria visível para o git)', () => {
    expect(runCli(['50', join(dir, 'conversa.txt')], io)).toBe(1);
    expect(errors[0]).toContain('.local.txt');
  });
});
