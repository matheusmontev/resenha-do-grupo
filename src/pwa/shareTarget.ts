/**
 * Share target do Android, SEM servidor.
 *
 * 1. O WhatsApp (ou outro app) compartilha o `.txt`/`.zip` com a PWA instalada: o Android faz um POST
 *    `multipart/form-data` para `SHARE_ACTION` (declarado no manifest, `src/pwa/manifest.ts`).
 * 2. O service worker (`src/sw.ts`) intercepta esse POST com `handleShareTarget`: guarda o arquivo na Cache API
 *    (só neste aparelho, num cache próprio) e responde com um redirecionamento 303 para `SHARE_REDIRECT`.
 *    Nada sai do aparelho: o POST nunca chega à rede.
 * 3. O Estúdio (`useSharedFile`) lê o arquivo com `takeSharedFile`, que APAGA o cache logo em seguida
 *    (mesmo se a leitura falhar), e entrega o `File` pelo mesmo caminho do `onFile`.
 *
 * Código puro (Cache API, `Request`, `Response`, `File`): roda no service worker, na UI e nos testes em Node.
 */

/** Caminho do POST do share target (o `action` do manifest). */
export const SHARE_ACTION = '/compartilhar';
/** Para onde o service worker manda depois de guardar o arquivo. */
export const SHARE_REDIRECT = '/estudio?compartilhado=1';
/** Parâmetro da query que avisa o Estúdio de que há um arquivo compartilhado esperando. */
export const SHARE_QUERY_PARAM = 'compartilhado';
/** Nome do campo de arquivo no `multipart/form-data` (o `params.files[].name` do manifest). */
export const SHARE_FILE_FIELD = 'arquivo';
/** Tipos aceitos (o `params.files[].accept` do manifest). */
export const SHARE_ACCEPT = [
  '.txt',
  '.zip',
  'text/plain',
  'application/zip',
  'application/x-zip-compressed',
] as const;

/** Cache próprio do arquivo compartilhado; não se mistura com o precache do app. */
export const SHARE_CACHE = 'resenha-compartilhado';
/** Chave (URL interna, nunca requisitada na rede) do arquivo guardado. */
const SHARE_KEY = '/__resenha-compartilhado__';
const NAME_HEADER = 'X-Resenha-Nome';

/**
 * Subconjunto da Cache API usado aqui (os testes passam um falso em memória). Declarado à mão porque este
 * arquivo também é lido pelo `vite.config.ts` (via manifest), num programa sem os tipos de navegador.
 */
export interface CacheLike {
  put(key: string, response: Response): Promise<void>;
  match(key: string): Promise<Response | undefined>;
}
export interface CacheStorageLike {
  open(name: string): Promise<CacheLike>;
  delete(name: string): Promise<boolean>;
}

function isAccepted(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase().split(';')[0]?.trim() ?? '';
  return name.endsWith('.txt') || name.endsWith('.zip') || (SHARE_ACCEPT as readonly string[]).includes(type);
}

/**
 * Alguns apps compartilham o arquivo sem extensão no nome; o Estúdio só aceita `.txt`/`.zip`.
 * Completa a extensão pelo tipo quando ela falta.
 */
export function withExtension(name: string, type: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.zip')) return name;
  const mime = type.toLowerCase().split(';')[0]?.trim() ?? '';
  if (mime === 'application/zip' || mime === 'application/x-zip-compressed') return `${name}.zip`;
  if (mime === 'text/plain') return `${name}.txt`;
  return name;
}

/** Escolhe o primeiro arquivo aceito do formulário compartilhado (`null` se não veio nenhum). */
export function pickSharedFile(form: FormData): File | null {
  const files = form.getAll(SHARE_FILE_FIELD).filter((value): value is File => typeof value !== 'string');
  return files.find(isAccepted) ?? null;
}

/** Guarda o arquivo no cache próprio (substitui um anterior que tenha sobrado). */
export async function storeSharedFile(storage: CacheStorageLike, file: File): Promise<void> {
  const cache = await storage.open(SHARE_CACHE);
  await cache.put(
    SHARE_KEY,
    // Bytes (não o `File` direto): funciona igual em qualquer implementação de `Blob`/`Response`.
    new Response(await file.arrayBuffer(), {
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        [NAME_HEADER]: encodeURIComponent(file.name),
      },
    }),
  );
}

/**
 * Lê e APAGA o arquivo compartilhado. `null` se não há nenhum.
 * O cache é apagado sempre, até quando a leitura falha: o arquivo não fica esquecido no aparelho.
 */
export async function takeSharedFile(storage: CacheStorageLike): Promise<File | null> {
  try {
    const cache = await storage.open(SHARE_CACHE);
    const response = await cache.match(SHARE_KEY);
    if (!response) return null;
    const bytes = await response.arrayBuffer();
    const type = response.headers.get('Content-Type') ?? '';
    let name = 'conversa.txt';
    try {
      name = decodeURIComponent(response.headers.get(NAME_HEADER) ?? '') || name;
    } catch {
      // Cabeçalho malformado: fica o nome genérico; o conteúdo é o que importa.
    }
    return new File([bytes], withExtension(name, type), {
      type: type === 'application/octet-stream' ? '' : type,
    });
  } finally {
    await storage.delete(SHARE_CACHE);
  }
}

/**
 * Trata o POST do share target dentro do service worker: guarda o arquivo (se veio um aceito) e redireciona
 * para o Estúdio. Sem arquivo aceito, o Estúdio não encontra nada e avisa a pessoa.
 * POST vindo de outro site (`isTrustedShareLaunch` falso) é descartado sem guardar nada.
 * Sempre responde com 303 (o navegador segue com GET): um erro aqui não pode deixar a PWA numa tela em branco.
 */
export async function handleShareTarget(
  request: Request,
  storage: CacheStorageLike,
  origin: string,
): Promise<Response> {
  try {
    await storage.delete(SHARE_CACHE);
    if (!isTrustedShareLaunch(request, origin)) {
      console.warn('[share target] POST de outro site ignorado');
      return new Response(null, { status: 303, headers: { Location: SHARE_REDIRECT } });
    }
    const file = pickSharedFile(await request.formData());
    if (file) await storeSharedFile(storage, file);
  } catch (error) {
    console.error('[share target] não foi possível guardar o arquivo compartilhado', error);
  }
  return new Response(null, { status: 303, headers: { Location: SHARE_REDIRECT } });
}

/**
 * `true` se o POST parece vir do próprio sistema (o "Compartilhar" do Android) e não de um formulário de outro
 * site tentando empurrar um arquivo para o Estúdio. O lançamento pelo sistema não tem site de origem:
 * `Sec-Fetch-Site: none` (ou o cabeçalho ausente, quando o navegador não o expõe ao service worker) e sem
 * `Referer` de outra origem. Um POST entre sites traz `cross-site`/`same-site` ou um `Referer` externo.
 */
export function isTrustedShareLaunch(request: Request, origin: string): boolean {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site !== null && site !== 'none' && site !== 'same-origin') return false;
  if (request.referrer && request.referrer !== 'about:client') {
    try {
      if (new URL(request.referrer).origin !== origin) return false;
    } catch {
      return false;
    }
  }
  return true;
}

/** `true` se a requisição é o POST do share target (mesma origem do service worker). */
export function isShareTargetRequest(request: Request, origin: string): boolean {
  if (request.method !== 'POST') return false;
  const url = new URL(request.url);
  return url.origin === origin && url.pathname.replace(/\/+$/, '') === SHARE_ACTION;
}
