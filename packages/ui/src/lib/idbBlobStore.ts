import { MemoryBlobStore, type BlobStore } from 'capivatex-core';

const DB_NAME = 'capivatex-history';
const STORE = 'blobs';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB indisponível.'));
  });
}

const wrap = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Falha no IndexedDB.'));
  });

class IdbBlobStore implements BlobStore {
  private db: Promise<IDBDatabase> | undefined;
  private tx(mode: IDBTransactionMode) {
    this.db ??= open();
    return this.db.then((db) => db.transaction(STORE, mode).objectStore(STORE));
  }
  async get(key: string) {
    const value = await wrap((await this.tx('readonly')).get(key));
    return value instanceof Uint8Array ? value : undefined;
  }
  async put(key: string, data: Uint8Array) {
    await wrap((await this.tx('readwrite')).put(data, key));
  }
  async delete(key: string) {
    await wrap((await this.tx('readwrite')).delete(key));
  }
  async keys(prefix: string) {
    const all = await wrap((await this.tx('readonly')).getAllKeys());
    return all.filter((k): k is string => typeof k === 'string' && k.startsWith(prefix));
  }
}

/** IndexedDB quando existe (web e WebView do Tauri); memória nos testes. */
export const createBlobStore = (): BlobStore =>
  typeof indexedDB === 'undefined' ? new MemoryBlobStore() : new IdbBlobStore();
