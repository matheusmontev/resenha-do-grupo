import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { cloneReport } from '../testing/reports.ts';
import { ReportView } from './ReportView.tsx';

const section = (id: string) => document.querySelector<HTMLElement>(`[data-section="${id}"]`)!;
const ZERO_MEDIA = { image: 0, video: 0, audio: 0, sticker: 0, gif: 0, document: 0, other: 0 };

/** 'AAAA-MM' de `count` meses seguidos a partir de `year`/`month` (1–12). */
function monthKeys(year: number, month: number, count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(year, month - 1 + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

/** Troca o nome de uma pessoa em todo o relatório (pessoas, perfis, troféus, pares, pair). */
function renamePerson(r: ReturnType<typeof cloneReport>, from: string, to: string) {
  const swap = (n: string) => (n === from ? to : n);
  for (const p of r.stats.people) p.name = swap(p.name);
  for (const p of r.profiles) p.name = swap(p.name);
  for (const t of r.trophies) {
    t.winner = swap(t.winner);
    t.coWinners = t.coWinners.map(swap);
  }
  for (const rp of r.stats.replyPairs) {
    rp.from = swap(rp.from);
    rp.to = swap(rp.to);
  }
  if (r.stats.pair) {
    for (const list of [
      r.stats.pair.starts,
      r.stats.pair.goodMorning,
      r.stats.pair.goodNight,
      r.stats.pair.loveWords,
      r.stats.pair.medianReplyMinutes,
    ]) {
      for (const c of list) c.key = swap(c.key);
    }
  }
}

describe('ReportView: casos de borda extras (testador)', () => {
  it('topEmojis vazio: só o bloco de emojis some; palavras, mídias e risadas continuam', () => {
    const r = cloneReport(reportGrupo);
    r.stats.topEmojis = [];
    render(<ReportView report={r} />);
    const content = section('conteudo');
    expect(within(content).queryByRole('heading', { name: 'Emojis do coração' })).not.toBeInTheDocument();
    expect(content.querySelector('[data-block="emojis"]')).toBeNull();
    expect(within(content).getByRole('heading', { name: 'Palavras mais usadas' })).toBeInTheDocument();
    expect(within(content).getByRole('heading', { name: 'Mídias por tipo' })).toBeInTheDocument();
    expect(within(content).getByRole('heading', { name: 'Risadas' })).toBeInTheDocument();
  });

  it('todos os media = 0 na dupla: frente a frente mostra 0 × 0 sem NaN', () => {
    const r = cloneReport(reportDupla);
    for (const p of r.stats.people) p.media = { ...ZERO_MEDIA };
    r.stats.totals.media = 0;
    r.stats.totals.audios = 0;
    r.stats.totals.stickers = 0;
    render(<ReportView report={r} />);
    const duel = section('frente-a-frente');
    expect(duel.textContent).not.toMatch(/NaN|Infinity|undefined/);
    expect(screen.getByText(/Ninguém mandou foto, áudio nem figurinha/)).toBeInTheDocument();
    // Barra de 0 × 0 divide ao meio.
    const audioRow = within(duel).getByText('Áudios').closest('.duel-row')!;
    expect(audioRow).toHaveTextContent('Larissa Prado: 0');
    expect(audioRow).toHaveTextContent('Gustavo Nery: 0');
    expect(audioRow.querySelector<HTMLElement>('.duel-bar-a')!.style.width).toBe('50%');
  });

  it('24 meses: 24 colunas, tabela com 24 linhas e o ano aparece para cada ano do período', () => {
    const r = cloneReport(reportGrupo);
    const keys = monthKeys(2025, 12, 24); // dez/2025 … nov/2027
    r.stats.byMonth = keys.map((key, i) => ({ key, count: i === 5 ? 500 : 100 }));
    render(<ReportView report={r} />);
    const ritmo = section('ritmo');
    const [months] = within(ritmo).getAllByRole('img');
    expect(months!.querySelectorAll('rect')).toHaveLength(24);
    expect(months).toHaveAccessibleName(/24 meses\. Pico em maio de 2026/);
    const table = within(ritmo).getAllByRole('table', { hidden: true })[0]!;
    expect(within(table).getAllByRole('row', { hidden: true })).toHaveLength(25);
    // Os rótulos visíveis precisam marcar 2025, 2026 e 2027; senão não dá para saber de que ano é cada "jan".
    const labels = months!.closest('.col-chart')!.querySelector('.col-chart-labels')!;
    const years = [...labels.querySelectorAll('small')].map((s) => s.textContent);
    expect(years).toEqual(expect.arrayContaining(['2025', '2026', '2027']));
  });

  it('mapa de calor todo zero, exceto uma célula: ela é o pico e a única colorida', () => {
    const r = cloneReport(reportGrupo);
    r.stats.heatmap = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
    r.stats.heatmap[3]![22] = 7; // quarta-feira, 22h
    r.stats.byWeekday = [0, 0, 0, 7, 0, 0, 0];
    render(<ReportView report={r} />);
    const ritmo = section('ritmo');
    const heat = within(ritmo).getByRole('img', { name: /Mapa de calor/ });
    expect(heat).toHaveAccessibleName(/quarta-feira às 22h, com 7 mensagens/);
    const filled = heat.querySelectorAll('rect:not(.heat-cell-empty)');
    expect(filled).toHaveLength(1);
    expect((filled[0] as SVGElement).style.fillOpacity).toBe('1');
    // A tabela dia × hora também tem uma coluna "22h"; o destaque é o `strong` do horário nobre.
    expect(within(ritmo).getByText('22h', { selector: 'strong' })).toBeInTheDocument();
    expect(within(ritmo).getByText('quarta-feira', { selector: 'strong' })).toBeInTheDocument();
  });

  it('nome de 80 caracteres sem espaço aparece inteiro no pódio, na lista, nos troféus e no perfil', () => {
    const r = cloneReport(reportGrupo);
    const longName = 'A'.repeat(40) + 'B'.repeat(40);
    renamePerson(r, 'Ana Clara Ribeiro', longName);
    render(<ReportView report={r} />);
    expect(within(section('podio')).getAllByText(longName).length).toBeGreaterThanOrEqual(2);
    expect(within(section('perfis')).getByRole('heading', { level: 3, name: longName })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('…');
  });

  it('nome com emoji e pessoa-telefone na dupla: capa, frente a frente e perfis', () => {
    const r = cloneReport(reportDupla);
    renamePerson(r, 'Larissa Prado', 'Lari 🌻✨');
    renamePerson(r, 'Gustavo Nery', '+55 11 98765-4321');
    render(<ReportView report={r} />);
    expect(screen.getByText('Lari 🌻✨ e +55 11 98765-4321')).toBeInTheDocument();
    const duel = section('frente-a-frente');
    expect(within(duel).getByText('Lari 🌻✨: 1,8 min')).toBeInTheDocument();
    expect(within(duel).getByText('+55 11 98765-4321: 3,4 min')).toBeInTheDocument();
    expect(within(section('perfis')).getByRole('heading', { name: 'Lari 🌻✨' })).toBeInTheDocument();
  });

  it('replyPairs vazio: some só "Quem responde quem"; puxar conversa e tempo de resposta ficam', () => {
    const r = cloneReport(reportGrupo);
    r.stats.replyPairs = [];
    render(<ReportView report={r} />);
    const inter = section('interacao');
    expect(within(inter).queryByRole('heading', { name: 'Quem responde quem' })).not.toBeInTheDocument();
    expect(within(inter).getByRole('list', { name: 'Quem mais puxa conversa' })).toBeInTheDocument();
    expect(within(inter).getByRole('list', { name: /Tempo mediano de resposta/ })).toBeInTheDocument();
  });

  it('pair com listas vazias (medianas, bom dia…): frente a frente mostra 0 e não quebra', () => {
    const r = cloneReport(reportDupla);
    r.stats.pair = {
      ...r.stats.pair!,
      medianReplyMinutes: [],
      goodMorning: [],
      goodNight: [],
      loveWords: [],
    };
    render(<ReportView report={r} />);
    const duel = section('frente-a-frente');
    expect(within(duel).getByText('Larissa Prado: 1,8 min')).toBeInTheDocument();
    const morning = within(duel).getByText('Bom dia').closest('.duel-row')!;
    expect(morning).toHaveTextContent('Larissa Prado: 0');
    expect(duel.textContent).not.toMatch(/NaN|undefined/);
  });

  it('dupla sem `pair` (opcional no contrato): some bom dia/boa noite/carinho, o resto fica', () => {
    const r = cloneReport(reportDupla);
    delete r.stats.pair;
    render(<ReportView report={r} />);
    const duel = section('frente-a-frente');
    expect(within(duel).queryByText('Bom dia')).not.toBeInTheDocument();
    expect(within(duel).getByText('Mensagens')).toBeInTheDocument();
    expect(within(duel).getByText('Tempo de resposta')).toBeInTheDocument();
  });

  it('tempo de resposta: quem é mais rápido fica com a fatia maior da barra', () => {
    render(<ReportView report={reportDupla} />);
    const row = within(section('frente-a-frente')).getByText('Tempo de resposta').closest('.duel-row')!;
    // Larissa (A) responde em 1,8 min e Gustavo (B) em 3,4 min: A precisa ficar com mais de 50%.
    const widthA = parseFloat(row.querySelector<HTMLElement>('.duel-bar-a')!.style.width);
    expect(widthA).toBeGreaterThan(50);
    expect(widthA).toBeCloseTo((3.4 / (1.8 + 3.4)) * 100, 1);
  });

  it('as duas pessoas da dupla nunca responderam: "nunca respondeu" dos dois lados e barra vazia', () => {
    const r = cloneReport(reportDupla);
    for (const p of r.stats.people) p.medianReplyMinutes = null;
    r.stats.pair!.medianReplyMinutes = [];
    render(<ReportView report={r} />);
    const row = within(section('frente-a-frente')).getByText('Tempo de resposta').closest('.duel-row')!;
    expect(row).toHaveTextContent('Larissa Prado: nunca respondeu');
    expect(row).toHaveTextContent('Gustavo Nery: nunca respondeu');
    // Sem comparação possível, a barra fica vazia (ciclo 3).
    expect(row.querySelector('.duel-bar-empty')).not.toBeNull();
    expect(row.querySelector('.duel-bar-a')).toBeNull();
  });

  it('empate triplo: "Empate entre A, B e C"', () => {
    const r = cloneReport(reportGrupo);
    const t = r.trophies[0]!;
    t.winner = 'Ana Clara Ribeiro';
    t.coWinners = ['Bruno Tavares', '+55 21 90000-1234'];
    render(<ReportView report={r} />);
    const card = document.querySelector<HTMLElement>(`[data-trophy="${t.id}"]`)!;
    expect(card).toHaveTextContent('Empate entre Ana Clara Ribeiro, Bruno Tavares e +55 21 90000-1234');
  });

  it('com mais de 5 pessoas sem resposta, a nota resume a quantidade', () => {
    const r = cloneReport(reportGrupo);
    for (const p of r.stats.people.slice(0, 7)) p.medianReplyMinutes = null;
    render(<ReportView report={r} />);
    expect(
      within(section('interacao')).getByText(/8 pessoas nunca responderam ninguém\./),
    ).toBeInTheDocument();
  });

  it('ninguém respondeu ninguém: mensagem própria no lugar do ranking', () => {
    const r = cloneReport(reportGrupo);
    for (const p of r.stats.people) p.medianReplyMinutes = null;
    r.stats.replyPairs = [];
    render(<ReportView report={r} />);
    expect(screen.getByText(/Ninguém respondeu ninguém por aqui/)).toBeInTheDocument();
  });

  it('limites do recolhimento: 12 pessoas mostram todas; 13 recolhem em 10', () => {
    const r12 = cloneReport(reportGrupo); // 12 pessoas no exemplo
    const { unmount } = render(<ReportView report={r12} />);
    const all12 = screen.getByRole('list', { name: 'Mensagens por pessoa' });
    expect(within(all12).getAllByRole('listitem')).toHaveLength(12);
    expect(within(section('podio')).queryByRole('button', { name: /Ver todos/ })).not.toBeInTheDocument();
    unmount();

    const r13 = cloneReport(reportGrupo);
    r13.stats.people.push({ ...r13.stats.people[11]!, name: 'Pessoa Treze', messages: 1 });
    render(<ReportView report={r13} />);
    const all13 = screen.getByRole('list', { name: 'Mensagens por pessoa' });
    expect(within(all13).getAllByRole('listitem')).toHaveLength(10);
    const toggle = within(section('podio')).getByRole('button', { name: 'Ver todos (13)' });
    fireEvent.click(toggle);
    expect(within(all13).getAllByRole('listitem')).toHaveLength(13);
    fireEvent.click(within(section('podio')).getByRole('button', { name: 'Mostrar menos' }));
    expect(within(all13).getAllByRole('listitem')).toHaveLength(10);
  });

  it('datas dos marcos usam o horário de parede (independe de TZ)', () => {
    render(<ReportView report={reportGrupo} />);
    const marcos = section('marcos');
    const s = reportGrupo.stats.longestSilence;
    expect(marcos).toHaveTextContent('De 10 de ago. de 2026, 01:12 até');
    expect(s.start).toBe(Date.UTC(2026, 7, 10, 1, 12, 0));
    expect(marcos).toHaveTextContent('Dia mais movimentado');
  });
});
