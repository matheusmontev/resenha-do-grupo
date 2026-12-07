import type { SystemEventKind } from '../types.ts';

/*
 * Linhas de sistema em pt-BR (entrou, saiu, adicionou…). Os textos variam entre versões do app;
 * os padrões são tolerantes (mudou/alterou, "deste grupo"/"do grupo", aspas retas ou curvas).
 * Só rodam em linhas já identificadas como candidatas a sistema, então o custo é pequeno.
 * Os grupos `(.+?)` são seguidos de literais, sem quantificadores aninhados.
 */

/** Evento reconhecido: tipo, pessoas envolvidas e, quando houver, nome do grupo citado. */
export interface SystemMatch {
  kind: SystemEventKind;
  actor?: string;
  /** Pessoas que sofreram a ação (pode ser mais de uma em "adicionou Bia e Caio"). */
  targets?: string[];
  /** Nome do grupo citado (criou o grupo "X", mudou o nome para "X"). */
  groupName?: string;
}

const Q = '["“”\'«»]';

type Rule = { re: RegExp; build: (m: RegExpExecArray) => SystemMatch };

function g(m: RegExpExecArray, i: number): string {
  return (m[i] ?? '').trim();
}

/** "Bia, Caio e Davi" → ["Bia", "Caio", "Davi"]. */
export function splitNames(list: string): string[] {
  return list
    .split(/, | e /)
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

const RULES: Rule[] = [
  {
    re: /criptografia de ponta a ponta/i,
    build: () => ({ kind: 'encryption_notice' }),
  },
  {
    re: /^(?:O )?c[óo]digo de seguran[çc]a de (.+?) (?:mudou|foi alterado)/i,
    build: (m) => ({ kind: 'security_code_changed', actor: g(m, 1) }),
  },
  {
    re: /^Seu c[óo]digo de seguran[çc]a com (.+?) (?:mudou|foi alterado)/i,
    build: (m) => ({ kind: 'security_code_changed', actor: g(m, 1) }),
  },
  {
    re: /c[óo]digo de seguran[çc]a/i,
    build: () => ({ kind: 'security_code_changed' }),
  },
  {
    re: new RegExp(`^(.+?) criou (?:o grupo|este grupo|a comunidade)(?: ${Q}(.*)${Q})?\\.?$`),
    build: (m) => {
      const groupName = g(m, 2);
      return groupName === ''
        ? { kind: 'created', actor: g(m, 1) }
        : { kind: 'created', actor: g(m, 1), groupName };
    },
  },
  {
    re: new RegExp(
      `^(.+?) (?:mudou|alterou) o (?:nome do grupo|nome deste grupo|assunto)(?: de ${Q}.*?${Q})? para ${Q}(.*)${Q}\\.?$`,
    ),
    build: (m) => ({ kind: 'renamed', actor: g(m, 1), groupName: g(m, 2) }),
  },
  {
    re: /^(.+?) (?:mudou|alterou) o (?:nome do grupo|nome deste grupo|assunto)/,
    build: (m) => ({ kind: 'renamed', actor: g(m, 1) }),
  },
  {
    re: /^(.+?) (?:mudou|alterou|apagou|removeu|adicionou) (?:a|o) (?:imagem|foto|[íi]cone)(?: (?:deste|do) grupo)?\.?$/,
    build: (m) => ({ kind: 'icon_changed', actor: g(m, 1) }),
  },
  {
    re: /^(.+?) (?:mudou|alterou|apagou|removeu|adicionou) a descri[çc][ãa]o(?: (?:deste|do) grupo)?/,
    build: (m) => ({ kind: 'description_changed', actor: g(m, 1) }),
  },
  {
    re: /^(.+?) (?:mudou|alterou) (?:as|a) configura[çc](?:ões|ão|oes|ao)(?: (?:deste|do) grupo)?/,
    build: (m) => ({ kind: 'admin_changed', actor: g(m, 1) }),
  },
  {
    re: /^(.+?) agora (?:é|e) (?:um |uma )?admin/,
    build: (m) => ({ kind: 'admin_changed', targets: [g(m, 1)] }),
  },
  {
    re: /^(.+?) n[ãa]o (?:é|e) mais (?:um |uma )?admin/,
    build: (m) => ({ kind: 'admin_changed', targets: [g(m, 1)] }),
  },
  {
    re: /^(.+?) (?:tornou|promoveu|deixou|removeu) (.+?) (?:como |a |de )?admin/,
    build: (m) => ({ kind: 'admin_changed', actor: g(m, 1), targets: [g(m, 2)] }),
  },
  {
    re: /^(.+?) (?:mudou|trocou) (?:o número de telefone|o n[úu]mero|seu n[úu]mero|de n[úu]mero)/,
    build: (m) => ({ kind: 'number_changed', actor: g(m, 1) }),
  },
  {
    re: /^(.+?) mudou para (\+?[\d][\d ()-]{5,})\.?$/,
    build: (m) => ({ kind: 'number_changed', actor: g(m, 1), targets: [g(m, 2)] }),
  },
  {
    re: /^(.+?) foi adicionad[oa](?:\(a\))?(?: por (.+?))?\.?$/,
    build: (m) => {
      const actor = g(m, 2);
      return actor === ''
        ? { kind: 'added', targets: [g(m, 1)] }
        : { kind: 'added', actor, targets: [g(m, 1)] };
    },
  },
  {
    re: /^(.+?) foi removid[oa](?:\(a\))?(?: por (.+?))?\.?$/,
    build: (m) => {
      const actor = g(m, 2);
      return actor === ''
        ? { kind: 'removed', targets: [g(m, 1)] }
        : { kind: 'removed', actor, targets: [g(m, 1)] };
    },
  },
  {
    re: /^(.+?) adicionou (.+?)\.?$/,
    build: (m) => ({ kind: 'added', actor: g(m, 1), targets: splitNames(g(m, 2)) }),
  },
  {
    re: /^(.+?) removeu (.+?)\.?$/,
    build: (m) => ({ kind: 'removed', actor: g(m, 1), targets: splitNames(g(m, 2)) }),
  },
  {
    re: /^(.+?) entrou(?: (?:usando|pelo|por meio do|via|no|na|nesta|neste|pela)\b.*)?\.?$/,
    build: (m) => ({ kind: 'joined', actor: g(m, 1) }),
  },
  {
    re: /^(.+?) saiu(?: (?:do|da|deste|desta) (?:grupo|comunidade))?\.?$/,
    build: (m) => ({ kind: 'left', actor: g(m, 1) }),
  },
];

/** Outras linhas de sistema conhecidas (viram `other`). */
const OTHER =
  /mensagens tempor[áa]rias|fixou uma mensagem|conta comercial|pediu para entrar|toque para (?:saber|ver|mudar)|bloqueou este contato|desbloqueou este contato|esta conversa é com|grupo foi|comunidade/i;

/** Reconhece uma linha de sistema; `null` se o texto não parece sistema. */
/** Linhas de sistema são curtas; acima disso nem tentamos (evita custo quadrático das regras com `(.+?)`). */
export const MAX_SYSTEM_LINE = 600;

export function classifySystem(content: string): SystemMatch | null {
  const s = content.trim();
  if (s.length > MAX_SYSTEM_LINE) return null;
  for (const rule of RULES) {
    const m = rule.re.exec(s);
    if (m) return rule.build(m);
  }
  if (OTHER.test(s)) return { kind: 'other' };
  return null;
}
