import { useEffect, useRef, useState } from 'react';
import { SHARE_QUERY_PARAM, takeSharedFile, type CacheStorageLike } from '../../pwa/shareTarget.ts';
import { navigate, useLocation } from '../router/router.ts';

/** `idle`: nada compartilhado · `loading`: lendo o arquivo guardado · `missing`: o arquivo não chegou. */
export type SharedFileStatus = 'idle' | 'loading' | 'missing';

function defaultStorage(): CacheStorageLike | null {
  return typeof window !== 'undefined' && 'caches' in window ? window.caches : null;
}

/**
 * Recebe o arquivo do share target do Android (`/estudio?compartilhado=1`, ver `src/pwa/shareTarget.ts`).
 * Lê o arquivo guardado pelo service worker (que é apagado do aparelho logo na leitura), entrega com `onFile`
 * — o mesmo caminho do seletor de arquivo — e tira o `?compartilhado` da URL (recarregar não repete nada).
 */
export function useSharedFile(
  onFile: (file: File) => void,
  getStorage: () => CacheStorageLike | null = defaultStorage,
): SharedFileStatus {
  const { search } = useLocation();
  const shared = new URLSearchParams(search).has(SHARE_QUERY_PARAM);
  // Chegou pelo share target: já começa "lendo" (a leitura do cache é assíncrona).
  const [status, setStatus] = useState<SharedFileStatus>(() => (shared ? 'loading' : 'idle'));
  // Uma leitura por chegada: o arquivo some do cache ao ser lido, então uma segunda leitura (ex.: efeitos
  // repetidos do StrictMode) acharia o cache vazio e avisaria "não chegou" à toa.
  const handled = useRef(false);
  const onFileRef = useRef(onFile);
  useEffect(() => {
    onFileRef.current = onFile;
  });

  useEffect(() => {
    if (!shared) {
      handled.current = false;
      return;
    }
    if (handled.current) return;
    handled.current = true;
    navigate('/estudio', { replace: true });
    const storage = getStorage();
    // Sem Cache API (navegador sem service worker), não há de onde ler: `null` cai em "não chegou".
    (storage ? takeSharedFile(storage) : Promise.resolve(null))
      .then((file) => {
        if (file) {
          setStatus('idle');
          onFileRef.current(file);
        } else {
          setStatus('missing');
        }
      })
      .catch((error: unknown) => {
        console.error('[share target] não foi possível ler o arquivo compartilhado', error);
        setStatus('missing');
      });
  }, [shared, getStorage]);

  return status;
}
