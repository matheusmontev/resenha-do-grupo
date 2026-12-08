import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryCaches } from './memoryCaches.ts';
import {
  SHARE_ACTION,
  SHARE_CACHE,
  SHARE_FILE_FIELD,
  SHARE_REDIRECT,
  handleShareTarget,
  isShareTargetRequest,
  isTrustedShareLaunch,
  pickSharedFile,
  storeSharedFile,
  takeSharedFile,
  withExtension,
} from './shareTarget.ts';

const ORIGIN = 'https://resenha.test';
const CHAT = '08/12/2026 10:00 - Ana: oi\n08/12/2026 10:01 - Bia: oi, Ana\n';

function form(...entries: [string, string | File][]): FormData {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

function sharePost(data: FormData, init: RequestInit = {}): Request {
  return new Request(`${ORIGIN}${SHARE_ACTION}`, { method: 'POST', body: data, ...init });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('pickSharedFile', () => {
  it('pega o .txt ou .zip do campo do manifest', () => {
    const txt = new File([CHAT], 'Conversa do WhatsApp com Ana.txt', { type: 'text/plain' });
    expect(pickSharedFile(form([SHARE_FILE_FIELD, txt]))).toBe(txt);
    const zip = new File([new Uint8Array([80, 75, 3, 4])], 'WhatsApp Chat - Ana.zip');
    expect(pickSharedFile(form([SHARE_FILE_FIELD, zip]))).toBe(zip);
  });

  it('aceita pelo tipo quando o nome não tem extensão', () => {
    const zip = new File([new Uint8Array([1])], 'export', { type: 'application/zip' });
    expect(pickSharedFile(form([SHARE_FILE_FIELD, zip]))).toBe(zip);
  });

  it('ignora texto solto, outros campos e arquivos que não são conversa', () => {
    const image = new File([new Uint8Array([1])], 'foto.jpg', { type: 'image/jpeg' });
    const txt = new File([CHAT], 'conversa.txt');
    expect(pickSharedFile(form(['texto', 'oi'], [SHARE_FILE_FIELD, 'só texto']))).toBeNull();
    expect(pickSharedFile(form(['outro', txt]))).toBeNull();
    expect(pickSharedFile(form([SHARE_FILE_FIELD, image]))).toBeNull();
    // Vários arquivos: o primeiro aceito.
    expect(pickSharedFile(form([SHARE_FILE_FIELD, image], [SHARE_FILE_FIELD, txt]))).toBe(txt);
  });
});

describe('withExtension', () => {
  it('completa a extensão pelo tipo e mantém nomes que já têm', () => {
    expect(withExtension('export', 'application/zip')).toBe('export.zip');
    expect(withExtension('export', 'application/x-zip-compressed')).toBe('export.zip');
    expect(withExtension('export', 'text/plain;charset=utf-8')).toBe('export.txt');
    expect(withExtension('Chat.TXT', 'application/zip')).toBe('Chat.TXT');
    expect(withExtension('export', '')).toBe('export');
  });
});

describe('guardar e retirar o arquivo compartilhado', () => {
  it('devolve o mesmo conteúdo e nome (com acentos) e apaga o cache na leitura', async () => {
    const caches = new MemoryCaches();
    const file = new File([CHAT], 'Conversa do WhatsApp com Família 🎉.txt', { type: 'text/plain' });
    await storeSharedFile(caches, file);
    expect(caches.size(SHARE_CACHE)).toBe(1);

    const taken = await takeSharedFile(caches);
    expect(taken?.name).toBe('Conversa do WhatsApp com Família 🎉.txt');
    expect(await taken?.text()).toBe(CHAT);
    expect(caches.stores.has(SHARE_CACHE)).toBe(false);
    // Segunda leitura: nada.
    expect(await takeSharedFile(caches)).toBeNull();
  });

  it('preserva bytes de .zip', async () => {
    const caches = new MemoryCaches();
    const bytes = new Uint8Array([80, 75, 3, 4, 0, 255, 10]);
    await storeSharedFile(caches, new File([bytes], 'WhatsApp Chat.zip', { type: 'application/zip' }));
    const taken = await takeSharedFile(caches);
    expect(new Uint8Array((await taken?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(bytes);
    expect(taken?.type).toBe('application/zip');
  });

  it('apaga o cache mesmo se a leitura falhar', async () => {
    const caches = new MemoryCaches();
    await storeSharedFile(caches, new File([CHAT], 'c.txt'));
    vi.spyOn(Response.prototype, 'arrayBuffer').mockRejectedValue(new Error('disco'));
    await expect(takeSharedFile(caches)).rejects.toThrow('disco');
    expect(caches.stores.has(SHARE_CACHE)).toBe(false);
  });
});

describe('handleShareTarget (service worker)', () => {
  it('guarda o arquivo e redireciona com 303 para o Estúdio', async () => {
    const caches = new MemoryCaches();
    const file = new File([CHAT], 'conversa.txt', { type: 'text/plain' });
    const response = await handleShareTarget(sharePost(form([SHARE_FILE_FIELD, file])), caches, ORIGIN);
    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe(SHARE_REDIRECT);
    expect(await (await takeSharedFile(caches))?.text()).toBe(CHAT);
  });

  it('sem arquivo aceito: não guarda nada (e limpa sobra antiga), mas redireciona igual', async () => {
    const caches = new MemoryCaches();
    await storeSharedFile(caches, new File(['velho'], 'velho.txt'));
    const response = await handleShareTarget(sharePost(form(['texto', 'olha isso'])), caches, ORIGIN);
    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe(SHARE_REDIRECT);
    expect(await takeSharedFile(caches)).toBeNull();
  });

  it('corpo inválido não derruba a PWA: registra o erro e redireciona', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const caches = new MemoryCaches();
    const request = new Request(`${ORIGIN}${SHARE_ACTION}`, { method: 'POST', body: 'não é multipart' });
    const response = await handleShareTarget(request, caches, ORIGIN);
    expect(response.status).toBe(303);
    expect(error).toHaveBeenCalled();
    expect(await takeSharedFile(caches)).toBeNull();
  });

  it('isShareTargetRequest: só o POST do caminho do manifest, na mesma origem', () => {
    expect(isShareTargetRequest(new Request(`${ORIGIN}${SHARE_ACTION}`, { method: 'POST' }), ORIGIN)).toBe(
      true,
    );
    expect(isShareTargetRequest(new Request(`${ORIGIN}${SHARE_ACTION}/`, { method: 'POST' }), ORIGIN)).toBe(
      true,
    );
    expect(isShareTargetRequest(new Request(`${ORIGIN}${SHARE_ACTION}`), ORIGIN)).toBe(false);
    expect(isShareTargetRequest(new Request(`${ORIGIN}/estudio`, { method: 'POST' }), ORIGIN)).toBe(false);
    expect(
      isShareTargetRequest(new Request(`https://outro.test${SHARE_ACTION}`, { method: 'POST' }), ORIGIN),
    ).toBe(false);
  });

  it('POST de outro site (CSRF) é ignorado: nada guardado, redireciona igual', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const caches = new MemoryCaches();
    const file = new File([CHAT], 'intruso.txt', { type: 'text/plain' });
    for (const init of [
      { headers: { 'Sec-Fetch-Site': 'cross-site' } },
      { headers: { 'Sec-Fetch-Site': 'same-site' } },
      { referrer: 'https://malicioso.test/pagina' },
    ]) {
      const response = await handleShareTarget(
        sharePost(form([SHARE_FILE_FIELD, file]), init),
        caches,
        ORIGIN,
      );
      expect(response.status).toBe(303);
      expect(await takeSharedFile(caches)).toBeNull();
    }
    expect(warn).toHaveBeenCalledTimes(3);
  });
});

describe('isTrustedShareLaunch', () => {
  const post = (init: RequestInit) => new Request(`${ORIGIN}${SHARE_ACTION}`, { method: 'POST', ...init });

  it('aceita o lançamento pelo sistema (sem site de origem) e a própria origem', () => {
    expect(isTrustedShareLaunch(post({}), ORIGIN)).toBe(true);
    expect(isTrustedShareLaunch(post({ headers: { 'Sec-Fetch-Site': 'none' } }), ORIGIN)).toBe(true);
    expect(isTrustedShareLaunch(post({ headers: { 'Sec-Fetch-Site': 'same-origin' } }), ORIGIN)).toBe(true);
    expect(isTrustedShareLaunch(post({ referrer: `${ORIGIN}/estudio` }), ORIGIN)).toBe(true);
  });

  it('recusa cross-site, same-site e Referer de outra origem', () => {
    expect(isTrustedShareLaunch(post({ headers: { 'Sec-Fetch-Site': 'cross-site' } }), ORIGIN)).toBe(false);
    expect(isTrustedShareLaunch(post({ headers: { 'Sec-Fetch-Site': 'same-site' } }), ORIGIN)).toBe(false);
    expect(isTrustedShareLaunch(post({ referrer: 'https://malicioso.test/' }), ORIGIN)).toBe(false);
  });
});
