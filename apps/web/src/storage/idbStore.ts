import type { BlobStore } from 'capivatex-core';

const DB_NAME = 'capivatex';
const STORE = 'files';

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Falha no IndexedDB'));
  });

/** Alternativa ao OPFS (navegadores sem escrita em OPFS): uma entrada por arquivo. */
export class IdbStore implements BlobStore {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(): Promise<IdbStore> {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    const db = await request(req);
    // Outra aba com uma versão nova do banco: fecha esta conexão em vez de bloqueá-la.
    db.onversionchange = () => db.close();
    return new IdbStore(db);
  }

  private store(mode: IDBTransactionMode): IDBObjectStore {
    return this.db.transaction(STORE, mode).objectStore(STORE);
  }

  async keys(prefix: string): Promise<string[]> {
    const range = prefix ? IDBKeyRange.bound(prefix, `${prefix}￿`) : undefined;
    return (await request(this.store('readonly').getAllKeys(range))).map(String);
  }

  async get(key: string): Promise<Uint8Array | undefined> {
    const value = await request(this.store('readonly').get(key));
    return value instanceof Uint8Array ? value : undefined;
  }

  async put(key: string, data: Uint8Array): Promise<void> {
    await request(this.store('readwrite').put(data, key));
  }

  async delete(key: string): Promise<void> {
    await request(this.store('readwrite').delete(key));
  }
}
