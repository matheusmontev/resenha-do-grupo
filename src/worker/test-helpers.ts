/**
 * Utilitários dos testes do worker e da UI: arquivos sintéticos (`.txt` e `.zip`) e espiões de rede.
 * Só para testes; não é importado pelo app.
 */
import JSZip from 'jszip';
import androidGrupo from '../../tests/fixtures/android-grupo.txt?raw';
import dataMesPrimeiro from '../../tests/fixtures/data-mes-primeiro.txt?raw';
import duplaAndroid from '../../tests/fixtures/dupla-android.txt?raw';
import duplaIphone from '../../tests/fixtures/dupla-iphone.txt?raw';
import inglesAndroid from '../../tests/fixtures/ingles-android.txt?raw';
import iphoneGrupo from '../../tests/fixtures/iphone-grupo.txt?raw';
import naoEConversa from '../../tests/fixtures/nao-e-conversa.txt?raw';
import umaPessoa from '../../tests/fixtures/uma-pessoa.txt?raw';
import type { WorkerFile } from './protocol.ts';

/** Fixtures sintéticas usadas nos testes do pipeline e do Estúdio. */
export const FIXTURES = {
  androidGrupo,
  iphoneGrupo,
  duplaAndroid,
  duplaIphone,
  inglesAndroid,
  dataMesPrimeiro,
  umaPessoa,
  naoEConversa,
} as const;

/** `Blob` com `name` (como um `File`), para rodar em Node e no jsdom. */
export function namedBlob(parts: BlobPart[], name: string): WorkerFile {
  const blob: WorkerFile = new Blob(parts);
  Object.defineProperty(blob, 'name', { value: name });
  return blob;
}

/** Bytes de um `.zip` com os arquivos dados. */
export async function zipBytes(files: Record<string, string | Uint8Array>): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) zip.file(path, content);
  return zip.generateAsync({ type: 'uint8array' });
}

/** Espiões das APIs de rede. Cada chamada fica registrada em `calls` (nome da API). */
export interface NetworkSpy {
  calls: string[];
  restore(): void;
}

/**
 * Troca `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` e `navigator.sendBeacon` por espiões que
 * registram a chamada e falham. Funciona em Node e no jsdom. Chame `restore()` no fim do teste.
 */
export function spyOnNetwork(): NetworkSpy {
  const calls: string[] = [];
  const g = globalThis as unknown as Record<string, unknown>;
  const saved = new Map<string, PropertyDescriptor | undefined>();

  const replace = (target: Record<string, unknown>, key: string, label: string, value: unknown) => {
    saved.set(label, Object.getOwnPropertyDescriptor(target, key));
    Object.defineProperty(target, key, { configurable: true, writable: true, value });
  };

  const blockedFunction = (label: string) =>
    function blocked() {
      calls.push(label);
      throw new Error(`rede bloqueada no teste: ${label}`);
    };
  const blockedClass = (label: string) =>
    class Blocked {
      constructor() {
        calls.push(label);
        throw new Error(`rede bloqueada no teste: ${label}`);
      }
    };

  replace(g, 'fetch', 'fetch', blockedFunction('fetch'));
  replace(g, 'XMLHttpRequest', 'XMLHttpRequest', blockedClass('XMLHttpRequest'));
  replace(g, 'WebSocket', 'WebSocket', blockedClass('WebSocket'));
  replace(g, 'EventSource', 'EventSource', blockedClass('EventSource'));
  const nav = (g.navigator ?? {}) as Record<string, unknown>;
  const hadNavigator = g.navigator !== undefined;
  if (!hadNavigator) replace(g, 'navigator', 'navigator', nav);
  replace(nav, 'sendBeacon', 'navigator.sendBeacon', blockedFunction('navigator.sendBeacon'));

  return {
    calls,
    restore() {
      const restoreOne = (target: Record<string, unknown>, key: string, label: string) => {
        const descriptor = saved.get(label);
        if (descriptor) Object.defineProperty(target, key, descriptor);
        else delete target[key];
      };
      restoreOne(nav, 'sendBeacon', 'navigator.sendBeacon');
      if (!hadNavigator) restoreOne(g, 'navigator', 'navigator');
      restoreOne(g, 'EventSource', 'EventSource');
      restoreOne(g, 'WebSocket', 'WebSocket');
      restoreOne(g, 'XMLHttpRequest', 'XMLHttpRequest');
      restoreOne(g, 'fetch', 'fetch');
    },
  };
}
