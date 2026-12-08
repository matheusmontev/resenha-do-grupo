import type { SystemEventKind } from '../types.ts';

/*
 * Linhas de sistema em pt-BR (entrou, saiu, adicionou…). Os textos variam entre versões do app;
 * os padrões são tolerantes (mudou/alterou, "deste grupo"/"do grupo", aspas retas ou curvas).
 *
 * Custo linear: cada regra tem duas etapas.
 * 1. `prefix`: ancorado no começo, com UM grupo preguiçoso `(.+?)` seguido de literal (o verbo).
 * 2. `tail` (opcional): ancorado, aplicado UMA vez ao resto da linha depois do verbo.
 * Se o `tail` falhar, a regra falha (não tenta outra ocorrência do verbo). Assim não há
 * backtracking quadrático nem com linhas longas e verbos repetidos.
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

/** Linhas de sistema são curtas; acima disso nem tentamos. */
export const MAX_SYSTEM_LINE = 600;

interface Rule {
  prefix: RegExp;
  tail?: RegExp;
  build: (actor: string, tail: RegExpExecArray | null, rest: string) => SystemMatch;
}

/** "Bia, Caio e Davi" → ["Bia", "Caio", "Davi"]. */
export function splitNames(list: string): string[] {
  return list
    .split(/, | e /)
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

const QUOTES = /^["“”'«»]|["“”'«»]$/g;

/** Tira aspas das pontas e o ponto final. */
function unquote(s: string): string {
  return s.trim().replace(/\.$/, '').trim().replace(QUOTES, '').trim();
}

function withActor(kind: SystemEventKind, actor: string): SystemMatch {
  return actor === '' ? { kind } : { kind, actor };
}

const GROUP = '(?:deste|do|desta|da) (?:grupo|comunidade)';

const RULES: Rule[] = [
  // ---- sem pessoa no começo ----
  {
    prefix: /^(?:O )?c[óo]digo de seguran[çc]a de (.+?) (?:mudou|foi alterado)/i,
    build: (a) => withActor('security_code_changed', a),
  },
  {
    prefix: /^Seu c[óo]digo de seguran[çc]a com (.+?) (?:mudou|foi alterado)/i,
    build: (a) => withActor('security_code_changed', a),
  },
  {
    prefix:
      /^(?:(?:As )?[Mm]ensagens temporárias|Esta conversa é com|Esta empresa|Toque para|Você (?:bloqueou|desbloqueou) este contato)()/,
    build: () => ({ kind: 'other' }),
  },
  // ---- "<pessoa> <verbo> …" ----
  {
    prefix: /^(.+?) criou (?:o grupo|este grupo|a comunidade|esta comunidade)/,
    tail: /^(?: (.+))?$/,
    build: (a, t) => {
      const name = unquote(t?.[1] ?? '');
      return name === '' ? withActor('created', a) : { ...withActor('created', a), groupName: name };
    },
  },
  {
    prefix: /^(.+?) (?:mudou|alterou) o (?:nome (?:deste|do|desta|da) (?:grupo|comunidade)|assunto)/,
    build: (a, _t, rest) => {
      // Novo nome: depois do primeiro ` para "…`; sem aspas, depois do último ` para `.
      const quoted = / para ["“”'«»]/.exec(rest);
      const i = quoted ? quoted.index : rest.lastIndexOf(' para ');
      const name = i >= 0 ? unquote(rest.slice(i + 6)) : '';
      return name === '' ? withActor('renamed', a) : { ...withActor('renamed', a), groupName: name };
    },
  },
  {
    prefix: /^(.+?) (?:mudou|alterou|apagou|removeu|adicionou|trocou) (?:a|o) (?:imagem|foto|[íi]cone)/,
    tail: new RegExp(`^(?: ${GROUP})?\\.?$`),
    build: (a) => withActor('icon_changed', a),
  },
  {
    prefix: /^(.+?) (?:mudou|alterou|apagou|removeu|adicionou) a descri[çc][ãa]o/,
    build: (a) => withActor('description_changed', a),
  },
  {
    prefix: /^(.+?) (?:mudou|alterou) (?:as|a) configura[çc](?:ões|ão|oes|ao)/,
    build: (a) => withActor('admin_changed', a),
  },
  {
    prefix: /^(.+?) (?:ativou|desativou) a aprova[çc][ãa]o/,
    build: (a) => withActor('admin_changed', a),
  },
  {
    prefix: /^(.+?) agora (?:é|e) /,
    tail: /^(?:um |uma )?admin(?:istrador[a]?)?\b.*$/,
    build: (a) => ({ kind: 'admin_changed', targets: [a] }),
  },
  {
    prefix: /^(.+?) n[ãa]o (?:é|e) mais /,
    tail: /^(?:um |uma )?admin(?:istrador[a]?)?\b.*$/,
    build: (a) => ({ kind: 'admin_changed', targets: [a] }),
  },
  {
    // "Ana tornou Bia admin", "Ana removeu Bia como admin": o alvo vai até " admin" no fim.
    prefix: /^(.+?) (?:tornou|promoveu|deixou|removeu) /,
    tail: /^(.+?) (?:como |a |de )?admin(?:istrador[a]?)?(?: do grupo)?\.?$/,
    build: (a, t) => ({ kind: 'admin_changed', actor: a, targets: [(t?.[1] ?? '').trim()] }),
  },
  {
    prefix: /^(.+?) (?:mudou|trocou|alterou) (?:o número de telefone|o n[úu]mero|seu n[úu]mero|de n[úu]mero)/,
    build: (a) => withActor('number_changed', a),
  },
  {
    prefix: /^(.+?) mudou para /,
    tail: /^(\+?\d[\d ()-]{5,})\.?$/,
    build: (a, t) => ({ kind: 'number_changed', actor: a, targets: [(t?.[1] ?? '').trim()] }),
  },
  {
    prefix: /^(.+?) foi adicionad[oa]/,
    tail: /^(?:\(a\))?(?: (?:por|pel[oa]) (.+?))?\.?$/,
    build: (a, t) => {
      const by = (t?.[1] ?? '').trim();
      return by === '' ? { kind: 'added', targets: [a] } : { kind: 'added', actor: by, targets: [a] };
    },
  },
  {
    prefix: /^(.+?) foi removid[oa]/,
    tail: /^(?:\(a\))?(?: (?:por|pel[oa]) (.+?))?\.?$/,
    build: (a, t) => {
      const by = (t?.[1] ?? '').trim();
      return by === '' ? { kind: 'removed', targets: [a] } : { kind: 'removed', actor: by, targets: [a] };
    },
  },
  {
    prefix: /^(.+?) adicionou /,
    tail: /^(.+?)\.?$/,
    build: (a, t) => ({ kind: 'added', actor: a, targets: splitNames(t?.[1] ?? '') }),
  },
  {
    prefix: /^(.+?) removeu /,
    tail: /^(.+?)\.?$/,
    build: (a, t) => ({ kind: 'removed', actor: a, targets: splitNames(t?.[1] ?? '') }),
  },
  {
    prefix: /^(.+?) entrou/,
    tail: /^(?: (?:usando|pelo|pela|por meio d[oa]|via|no|na|nesta|neste|para|em) .*)?\.?$/,
    build: (a) => withActor('joined', a),
  },
  {
    prefix: /^(.+?) saiu/,
    tail: new RegExp(`^(?: ${GROUP})?\\.?$`),
    build: (a) => withActor('left', a),
  },
  {
    prefix: /^(.+?) (?:fixou|desafixou) uma mensagem/,
    build: (a) => withActor('other', a),
  },
  {
    prefix:
      /^(.+?) (?:ativou|desativou|mudou|alterou|definiu) (?:as |o |a )?(?:mensagens temporárias|temporizador|duração)/,
    build: (a) => withActor('other', a),
  },
  {
    prefix: /^(.+?) pediu para entrar/,
    build: (a) => withActor('other', a),
  },
];

const ENCRYPTION = /criptografia de ponta a ponta/i;
const SECURITY_CODE = /c[óo]digo de seguran[çc]a/i;
/**
 * Aviso do app sobre o próprio grupo ("Armazenamento de mídia deste grupo foi atualizado"): sem pessoa no
 * começo, cita "deste grupo"/"desta comunidade". Último recurso, depois das regras com pessoa.
 */
const GROUP_NOTICE = /\b(?:deste|neste) grupo\b|\b(?:desta|nesta) comunidade\b/i;

/**
 * Mesma regra com o grupo guloso `(.+)`: acha a ÚLTIMA ocorrência do verbo em tempo linear. Usada uma
 * vez quando a cauda falha na primeira ocorrência ("Bia saiu com Ana saiu" → ator "Bia saiu com Ana").
 */
const GREEDY: ReadonlyMap<Rule, RegExp> = new Map(
  RULES.filter((r) => r.tail !== undefined && r.prefix.source.includes('(.+?)')).map((r) => [
    r,
    new RegExp(r.prefix.source.replace('(.+?)', '(.+)'), r.prefix.flags),
  ]),
);

/** `undefined`: o verbo nem aparece; `null`: apareceu, mas a cauda não fechou. */
function tryRule(rule: Rule, prefix: RegExp, s: string): SystemMatch | null | undefined {
  const m = prefix.exec(s);
  if (!m) return undefined;
  const rest = s.slice(m[0].length);
  let t: RegExpExecArray | null = null;
  if (rule.tail) {
    t = rule.tail.exec(rest);
    if (!t) return null;
  }
  return rule.build((m[1] ?? '').trim(), t, rest);
}

/** Aplica as regras sem o limite de tamanho (exportada só para o teste de escala). */
export function matchSystemRules(s: string, groupNotice = true): SystemMatch | null {
  if (ENCRYPTION.test(s)) return { kind: 'encryption_notice' };
  for (const rule of RULES) {
    const first = tryRule(rule, rule.prefix, s);
    if (first) return first;
    if (first === undefined) continue;
    // A cauda falhou na 1ª ocorrência do verbo: tenta a última (no máximo 2 tentativas por regra).
    const greedy = GREEDY.get(rule);
    const last = greedy === undefined ? undefined : tryRule(rule, greedy, s);
    if (last) return last;
  }
  if (SECURITY_CODE.test(s)) return { kind: 'security_code_changed' };
  if (groupNotice && GROUP_NOTICE.test(s)) return { kind: 'other' };
  return null;
}

/** `true` se o texto é um aviso do app sobre o próprio grupo ("… deste grupo …"). */
export function isGroupNotice(content: string): boolean {
  const s = content.trim();
  return s !== '' && s.length <= MAX_SYSTEM_LINE && GROUP_NOTICE.test(s);
}

/**
 * Reconhece uma linha de sistema; `null` se o texto não parece sistema (ou é longo demais para ser).
 * `groupNotice: false` ignora o último recurso "… deste grupo …" (usado em falas assinadas por alguém no
 * iPhone: quem decide é o parser, olhando quem assina).
 */
export function classifySystem(content: string, groupNotice = true): SystemMatch | null {
  const s = content.trim();
  if (s === '' || s.length > MAX_SYSTEM_LINE) return null;
  return matchSystemRules(s, groupNotice);
}
