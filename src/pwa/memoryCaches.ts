/** Cache API em memória, só para testes (Node e jsdom não têm `caches`). */
import type { CacheLike, CacheStorageLike } from './shareTarget.ts';

export class MemoryCaches implements CacheStorageLike {
  readonly stores = new Map<string, Map<string, Response>>();
  /** Nomes de cache apagados, na ordem. */
  readonly deleted: string[] = [];

  async open(name: string): Promise<CacheLike> {
    let store = this.stores.get(name);
    if (!store) {
      store = new Map();
      this.stores.set(name, store);
    }
    const entries = store;
    return {
      async put(key, response) {
        entries.set(key, response);
      },
      async match(key) {
        return entries.get(key)?.clone();
      },
    };
  }

  async delete(name: string): Promise<boolean> {
    this.deleted.push(name);
    return this.stores.delete(name);
  }

  /** Quantas entradas há no cache `name` (0 se não existe). */
  size(name: string): number {
    return this.stores.get(name)?.size ?? 0;
  }
}
