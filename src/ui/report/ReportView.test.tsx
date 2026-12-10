import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { bigGroup, cloneReport, withoutWords } from '../testing/reports.ts';
import { ReportView } from './ReportView.tsx';

const h2 = (name: string | RegExp) => screen.queryByRole('heading', { level: 2, name });
const section = (id: string) => document.querySelector<HTMLElement>(`[data-section="${id}"]`);

describe('ReportView: grupo', () => {
  it('mostra capa, pódio, gráficos, conteúdo, interação, marcos, troféus e perfis', () => {
    render(<ReportView report={reportGrupo} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Churrasco de Domingo 🔥' })).toBeInTheDocument();
    expect(screen.getByText('Retrospectiva do grupo')).toBeInTheDocument();
    for (const title of [
      'Pódio da falação',
      'Ritmo da conversa',
      'Do que se fala por aqui',
      'Quem conversa com quem',
      'Marcos',
      'Troféus',
      'Quem é quem',
    ]) {
      expect(h2(title)).toBeInTheDocument();
    }
    expect(h2('Frente a frente')).not.toBeInTheDocument();
  });

  it('mostra os totais da capa formatados em pt-BR', () => {
    render(<ReportView report={reportGrupo} />);
    const cover = section('capa')!;
    const total = reportGrupo.stats.totals.messages.toLocaleString('pt-BR');
    expect(within(cover).getByText(total)).toBeInTheDocument();
    expect(within(cover).getByText(/De 1 de dez\. de 2025 a 30 de nov\. de 2026/)).toBeInTheDocument();
  });

  it('o pódio tem as 3 pessoas que mais falaram, em ordem, e a lista completa', () => {
    render(<ReportView report={reportGrupo} />);
    const podium = screen.getByRole('list', { name: 'Pódio de quem mais mandou mensagem' });
    const items = within(podium).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('1º lugar');
    expect(items[0]).toHaveTextContent('Ana Clara Ribeiro');
    expect(items[2]).toHaveTextContent('Camila Rocha');
    const all = screen.getByRole('list', { name: 'Mensagens por pessoa' });
    expect(within(all).getAllByRole('listitem')).toHaveLength(reportGrupo.stats.people.length);
    // Nome longo e telefone como nome aparecem inteiros.
    expect(within(all).getByText('Luíza Albuquerque Fontes')).toBeInTheDocument();
    expect(within(all).getByText('+55 21 90000-1234')).toBeInTheDocument();
    // Fatia pequena não vira "0%".
    expect(within(all).getByText('142 msgs (<1%)')).toBeInTheDocument();
  });

  it('gráficos SVG têm role="img" e descrição', () => {
    render(<ReportView report={reportGrupo} />);
    const charts = within(section('ritmo')!).getAllByRole('img');
    expect(charts).toHaveLength(3);
    expect(charts[0]).toHaveAccessibleName(/Mensagens por mês, 12 meses\. Pico em fevereiro de 2026/);
    expect(charts[1]).toHaveAccessibleName(/dia da semana/);
    expect(charts[2]).toHaveAccessibleName(/Mapa de calor/);
    // Mapa de calor 7 × 24.
    expect(charts[2]!.querySelectorAll('rect')).toHaveLength(7 * 24);
  });

  it('empate vira "Empate entre" com todos os nomes', () => {
    render(<ReportView report={reportGrupo} />);
    const editor = reportGrupo.trophies.find((t) => t.coWinners.length > 0)!;
    const card = document.querySelector<HTMLElement>(`[data-trophy="${editor.id}"]`)!;
    expect(card).toHaveTextContent('Empate entre');
    for (const name of [editor.winner, ...editor.coWinners]) expect(card).toHaveTextContent(name);
  });

  it('quem nunca respondeu (medianReplyMinutes null) aparece numa nota, fora do ranking de tempo', () => {
    render(<ReportView report={reportGrupo} />);
    const interaction = section('interacao')!;
    expect(within(interaction).getByText('Sem resposta registrada: +55 21 90000-1234.')).toBeInTheDocument();
    const ranking = within(interaction).getByRole('list', { name: /Tempo mediano de resposta/ });
    expect(within(ranking).queryByText('+55 21 90000-1234')).not.toBeInTheDocument();
  });

  it('cada perfil mostra arquétipo e troféus', () => {
    render(<ReportView report={reportGrupo} />);
    const profiles = section('perfis')!;
    fireEvent.click(within(profiles).getByRole('button', { name: /Ver todos os perfis/ }));
    expect(within(profiles).getAllByRole('heading', { level: 3 })).toHaveLength(reportGrupo.profiles.length);
    expect(within(profiles).getByText('Motor da Resenha')).toBeInTheDocument();
    expect(within(profiles).getByRole('list', { name: 'Troféus de Ana Clara Ribeiro' })).toBeInTheDocument();
  });

  it('o sumário leva o foco para a seção sem mexer no # da URL', () => {
    window.history.replaceState(null, '', '/r#dados');
    render(<ReportView report={reportGrupo} />);
    fireEvent.click(screen.getByRole('button', { name: 'Troféus' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Troféus' }));
    expect(window.location.hash).toBe('#dados');
    window.history.replaceState(null, '', '/');
  });
});

describe('ReportView: conversa a dois', () => {
  it('troca pódio e interação por "Frente a frente"', () => {
    render(<ReportView report={reportDupla} />);
    expect(screen.getByText('Retrospectiva da conversa a dois')).toBeInTheDocument();
    expect(screen.getByText('Larissa Prado e Gustavo Nery')).toBeInTheDocument();
    expect(h2('Frente a frente')).toBeInTheDocument();
    expect(h2('Pódio da falação')).not.toBeInTheDocument();
    expect(h2('Quem conversa com quem')).not.toBeInTheDocument();
    expect(h2('Os dois')).toBeInTheDocument();
  });

  it('mostra bom dia, boa noite, carinho e tempo de resposta lado a lado', () => {
    render(<ReportView report={reportDupla} />);
    const duel = section('frente-a-frente')!;
    for (const label of ['Bom dia', 'Boa noite', 'Carinho', 'Tempo de resposta', 'Puxou conversa']) {
      expect(within(duel).getByText(label)).toBeInTheDocument();
    }
    expect(within(duel).getByText('Gustavo Nery: 298')).toBeInTheDocument();
    expect(within(duel).getByText('Larissa Prado: 1,8 min')).toBeInTheDocument();
  });

  it('uma pessoa que nunca respondeu aparece como "nunca respondeu"', () => {
    const r = cloneReport(reportDupla);
    r.stats.people[1]!.medianReplyMinutes = null;
    r.stats.pair!.medianReplyMinutes = r.stats.pair!.medianReplyMinutes.filter(
      (c) => c.key !== 'Gustavo Nery',
    );
    render(<ReportView report={r} />);
    expect(screen.getByText('Gustavo Nery: nunca respondeu')).toBeInTheDocument();
  });

  it('13 meses no gráfico mensal', () => {
    render(<ReportView report={reportDupla} />);
    const [months] = within(section('ritmo')!).getAllByRole('img');
    expect(months!.querySelectorAll('rect')).toHaveLength(13);
  });
});

describe('ReportView: casos de borda', () => {
  it('sem palavras (como no link compartilhável), a seção de palavras some e o resto continua', () => {
    render(<ReportView report={withoutWords(reportGrupo)} />);
    expect(screen.queryByRole('heading', { name: 'Palavras mais usadas' })).not.toBeInTheDocument();
    expect(document.querySelector('[data-block="palavras"]')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Emojis do coração' })).toBeInTheDocument();
    expect(screen.queryByText('Palavra favorita')).not.toBeInTheDocument();
  });

  it('com palavras, a seção aparece com as palavras em ordem', () => {
    render(<ReportView report={reportGrupo} />);
    const cloud = screen.getByRole('list', { name: /Palavras mais usadas/ });
    expect(within(cloud).getAllByRole('listitem')[0]).toHaveTextContent(reportGrupo.stats.topWords[0]!.key);
  });

  it('título ausente vira um nome padrão', () => {
    const grupo = cloneReport(reportGrupo);
    delete grupo.stats.title;
    const { unmount } = render(<ReportView report={grupo} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Grupo sem nome' })).toBeInTheDocument();
    unmount();
    const dupla = cloneReport(reportDupla);
    dupla.stats.title = '   ';
    render(<ReportView report={dupla} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Conversa a dois' })).toBeInTheDocument();
  });

  it('sem troféus e sem perfis, as duas seções somem (e saem do sumário)', () => {
    const r = cloneReport(reportGrupo);
    r.trophies = [];
    r.profiles = [];
    render(<ReportView report={r} />);
    expect(h2('Troféus')).not.toBeInTheDocument();
    expect(h2('Quem é quem')).not.toBeInTheDocument();
    const toc = screen.getByRole('navigation', { name: 'Seções do relatório' });
    expect(within(toc).queryByRole('button', { name: 'Troféus' })).not.toBeInTheDocument();
    expect(within(toc).queryByRole('button', { name: 'Perfis' })).not.toBeInTheDocument();
  });

  it('tops vazios, sem mídia e sem pares de resposta não quebram', () => {
    const r = cloneReport(reportGrupo);
    r.stats.topWords = [];
    r.stats.topEmojis = [];
    r.stats.replyPairs = [];
    for (const p of r.stats.people) {
      p.media = { image: 0, video: 0, audio: 0, sticker: 0, gif: 0, document: 0, other: 0 };
      p.laughs = 0;
      p.conversationStarts = 0;
    }
    r.stats.totals.laughs = 0;
    render(<ReportView report={r} />);
    expect(screen.queryByRole('heading', { name: 'Emojis do coração' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Quem responde quem' })).not.toBeInTheDocument();
    expect(screen.getByText(/Ninguém mandou foto, áudio nem figurinha/)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Quem mais ri' })).not.toBeInTheDocument();
  });

  it('um mês só vira um gráfico de uma coluna', () => {
    const r = cloneReport(reportGrupo);
    r.stats.byMonth = [{ key: '2026-03', count: r.stats.totals.messages }];
    render(<ReportView report={r} />);
    const [months] = within(section('ritmo')!).getAllByRole('img');
    expect(months!.querySelectorAll('rect')).toHaveLength(1);
    expect(months).toHaveAccessibleName(/1 mês\. Pico em março de 2026/);
  });

  it('silêncio de 0 h (D4) e nada apagado têm texto próprio', () => {
    const r = cloneReport(reportGrupo);
    r.stats.longestSilence = { start: r.stats.range.start, end: r.stats.range.start, hours: 0 };
    r.stats.totals.deleted = 0;
    for (const p of r.stats.people) p.deleted = 0;
    render(<ReportView report={r} />);
    expect(screen.getByText('0 h')).toBeInTheDocument();
    expect(screen.getByText(/Ninguém deixou a conversa esfriar/)).toBeInTheDocument();
    expect(screen.getByText(/Ninguém se arrependeu de nada/)).toBeInTheDocument();
  });

  it('grupo de 50 pessoas: listas e perfis começam recolhidos e abrem no botão', () => {
    render(<ReportView report={bigGroup(reportGrupo, 50)} />);
    expect(screen.getByText('Pessoa Número 1 da Silva Sauro Albuquerque', { selector: '.podium-name' }));
    const all = screen.getByRole('list', { name: 'Mensagens por pessoa' });
    expect(within(all).getAllByRole('listitem')).toHaveLength(10);
    fireEvent.click(within(section('podio')!).getByRole('button', { name: 'Ver todos (50)' }));
    expect(within(all).getAllByRole('listitem')).toHaveLength(50);

    const profiles = section('perfis')!;
    expect(within(profiles).getAllByRole('heading', { level: 3 })).toHaveLength(6);
    const more = within(profiles).getByRole('button', { name: 'Ver todos os perfis (50)' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(within(profiles).getAllByRole('heading', { level: 3 })).toHaveLength(50);
    expect(more).toHaveAttribute('aria-expanded', 'true');

    expect(screen.getByRole('button', { name: 'Ver todas (20)' })).toBeInTheDocument();
  });

  it('grupo com 2 pessoas mostra pódio de 2, sem lista extra', () => {
    const r = cloneReport(reportGrupo);
    r.stats.people = r.stats.people.slice(0, 2);
    r.profiles = r.profiles.slice(0, 2);
    render(<ReportView report={r} />);
    const podium = screen.getByRole('list', { name: 'Pódio de quem mais mandou mensagem' });
    expect(within(podium).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('list', { name: 'Mensagens por pessoa' })).not.toBeInTheDocument();
  });
});
