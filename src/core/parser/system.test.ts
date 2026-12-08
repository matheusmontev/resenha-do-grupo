import { describe, expect, it } from 'vitest';
import { classifySystem, matchSystemRules, splitNames } from './system.ts';

describe('classifySystem', () => {
  it.each([
    [
      'As mensagens e as ligações são protegidas com a criptografia de ponta a ponta.',
      { kind: 'encryption_notice' },
    ],
    [
      'As mensagens enviadas para este grupo agora estão protegidas com criptografia de ponta a ponta.',
      { kind: 'encryption_notice' },
    ],
    ['Você criou o grupo "Amigos"', { kind: 'created', actor: 'Você', groupName: 'Amigos' }],
    ['Ana criou o grupo “Amigos”', { kind: 'created', actor: 'Ana', groupName: 'Amigos' }],
    ['Ana criou este grupo', { kind: 'created', actor: 'Ana' }],
    ['Ana adicionou você', { kind: 'added', actor: 'Ana', targets: ['você'] }],
    ['Ana adicionou Bia, Caio e Davi', { kind: 'added', actor: 'Ana', targets: ['Bia', 'Caio', 'Davi'] }],
    ['Você foi adicionado(a)', { kind: 'added', targets: ['Você'] }],
    ['Bia foi adicionada por Ana', { kind: 'added', actor: 'Ana', targets: ['Bia'] }],
    ['Ana removeu Bia', { kind: 'removed', actor: 'Ana', targets: ['Bia'] }],
    ['Bia foi removida', { kind: 'removed', targets: ['Bia'] }],
    ['Bia entrou usando o link de convite deste grupo', { kind: 'joined', actor: 'Bia' }],
    ['Bia entrou', { kind: 'joined', actor: 'Bia' }],
    ['Bia saiu', { kind: 'left', actor: 'Bia' }],
    ['Bia saiu do grupo', { kind: 'left', actor: 'Bia' }],
    ['Ana mudou o nome do grupo de "A" para "B"', { kind: 'renamed', actor: 'Ana', groupName: 'B' }],
    ['Ana alterou o nome do grupo para “B”', { kind: 'renamed', actor: 'Ana', groupName: 'B' }],
    ['Ana mudou o assunto de "A" para "B"', { kind: 'renamed', actor: 'Ana', groupName: 'B' }],
    ['Ana mudou o nome do grupo', { kind: 'renamed', actor: 'Ana' }],
    ['Ana mudou a imagem deste grupo', { kind: 'icon_changed', actor: 'Ana' }],
    ['Ana apagou a foto do grupo', { kind: 'icon_changed', actor: 'Ana' }],
    ['Ana removeu o ícone do grupo', { kind: 'icon_changed', actor: 'Ana' }],
    ['Ana mudou a descrição do grupo', { kind: 'description_changed', actor: 'Ana' }],
    ['Ana apagou a descrição do grupo', { kind: 'description_changed', actor: 'Ana' }],
    ['Ana mudou as configurações do grupo para permitir…', { kind: 'admin_changed', actor: 'Ana' }],
    ['Bia agora é admin', { kind: 'admin_changed', targets: ['Bia'] }],
    ['Você agora é um admin', { kind: 'admin_changed', targets: ['Você'] }],
    ['Bia não é mais admin', { kind: 'admin_changed', targets: ['Bia'] }],
    [
      'O código de segurança de Bia mudou. Toque para saber mais.',
      { kind: 'security_code_changed', actor: 'Bia' },
    ],
    ['Seu código de segurança com Bia mudou.', { kind: 'security_code_changed', actor: 'Bia' }],
    [
      'Bia mudou o número de telefone para um novo número. Toque para enviar uma mensagem.',
      { kind: 'number_changed', actor: 'Bia' },
    ],
    [
      '+55 21 90000-0001 mudou para +55 21 90000-0002',
      {
        kind: 'number_changed',
        actor: '+55 21 90000-0001',
        targets: ['+55 21 90000-0002'],
      },
    ],
    ['Ana ativou as mensagens temporárias.', { kind: 'other', actor: 'Ana' }],
    ['Ana fixou uma mensagem', { kind: 'other', actor: 'Ana' }],
    // Ciclo 2, item 19.
    ['Ana alterou o ícone desta comunidade.', { kind: 'icon_changed', actor: 'Ana' }],
    ['Bia entrou para o grupo', { kind: 'joined', actor: 'Bia' }],
    ['Ana criou a comunidade "Bairro"', { kind: 'created', actor: 'Ana', groupName: 'Bairro' }],
    ['Bia foi removida por Ana', { kind: 'removed', actor: 'Ana', targets: ['Bia'] }],
    ['Ana ativou a aprovação de novos participantes', { kind: 'admin_changed', actor: 'Ana' }],
    ['Ana tornou Bia admin', { kind: 'admin_changed', actor: 'Ana', targets: ['Bia'] }],
    ['Ana removeu Bia como admin', { kind: 'admin_changed', actor: 'Ana', targets: ['Bia'] }],
    [
      'Ana mudou o nome do grupo de "A para B" para "C para D"',
      { kind: 'renamed', actor: 'Ana', groupName: 'C para D' },
    ],
    ['As mensagens temporárias foram ativadas.', { kind: 'other' }],
    ['Mensagens temporárias desativadas', { kind: 'other' }],
  ])('%s', (input, expected) => {
    expect(classifySystem(input)).toEqual(expected);
  });

  it('verbo seguido de texto que não fecha a regra não é sistema', () => {
    expect(classifySystem('Ana saiu correndo pra pegar o ônibus')).toBeNull();
    expect(classifySystem('Bia entrouxe pão')).toBeNull();
    expect(classifySystem('Ana mudou a foto de perfil dela')).toBeNull();
  });

  it('texto comum não é sistema', () => {
    expect(classifySystem('vamos sair hoje?')).toBeNull();
    expect(classifySystem('kkkkkk')).toBeNull();
  });

  it('linha acima do limite não é sistema', () => {
    expect(classifySystem(`${'Ana '.repeat(200)}saiu`)).toBeNull();
  });

  it('linha muito longa não trava (sem backtracking catastrófico)', () => {
    const long = 'a '.repeat(20000);
    const t0 = performance.now();
    classifySystem(long);
    classifySystem(`${long} adicionou ${long}`);
    expect(performance.now() - t0).toBeLessThan(500);
  });

  // Ciclo 2, item 11: as regras são lineares mesmo SEM o corte de tamanho. Um custo quadrático em
  // 40 mil caracteres levaria segundos; linear leva poucos milissegundos.
  it.each([
    ['admin sem "admin" no fim', 'Ana removeu ', 'uma publicação'],
    ['nome do grupo sem fechar', 'Ana mudou o nome do grupo de "', 'x'],
    ['foi adicionado sem fechar', 'Bia foi adicionada ', 'por'],
    ['entrou com texto', 'Ana entrou ', 'zzz'],
    ['saiu com texto', 'Ana saiu ', 'zzz'],
  ])('escala linear: %s', (_label, unit, end) => {
    const time = (n: number): number => {
      const s = unit.repeat(n) + end;
      const t0 = performance.now();
      for (let i = 0; i < 3; i++) matchSystemRules(s);
      return performance.now() - t0;
    };
    time(100); // aquecimento
    const big = time(4000);
    expect(big).toBeLessThan(300);
  });
});

describe('splitNames', () => {
  it('separa por vírgula e "e"', () => {
    expect(splitNames('Bia')).toEqual(['Bia']);
    expect(splitNames('Bia e Caio')).toEqual(['Bia', 'Caio']);
    expect(splitNames('Bia, Caio, Davi e Eva')).toEqual(['Bia', 'Caio', 'Davi', 'Eva']);
  });
});

describe('ciclo 3 · item 9: verbo repetido na linha', () => {
  it.each([
    ['Bia saiu com Ana saiu', { kind: 'left', actor: 'Bia saiu com Ana' }],
    ['Bia saiu', { kind: 'left', actor: 'Bia' }],
    ['Bia saiu do grupo', { kind: 'left', actor: 'Bia' }],
    [
      'Ana mudou a foto e depois mudou a foto do grupo',
      { kind: 'icon_changed', actor: 'Ana mudou a foto e depois' },
    ],
  ])('%s', (line, expected) => {
    expect(classifySystem(line)).toEqual(expected);
  });

  it('verbo repetido sem fecho válido continua null', () => {
    expect(classifySystem('Bia saiu com Ana saiu cedo')).toBeNull();
  });
});
