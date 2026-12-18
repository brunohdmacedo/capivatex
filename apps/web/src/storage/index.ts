import { MemStore, type BlobStore } from 'capivatex-core';
import { IdbStore } from './idbStore';
import { OpfsStore } from './opfsStore';

export type StorageKind = 'opfs' | 'indexeddb' | 'memory';

const PROBE = '.probe/capivatex';

/** Confirma que o armazenamento grava e lê de verdade (ex.: Safari antigo, modo privado). */
async function works(store: BlobStore): Promise<boolean> {
  try {
    const data = new Uint8Array([1, 2, 3]);
    await store.put(PROBE, data);
    const back = await store.get(PROBE);
    await store.delete(PROBE);
    return back?.length === 3;
  } catch {
    return false;
  }
}

/**
 * Escolhe o armazenamento dos projetos: OPFS, senão IndexedDB, senão memória (perde ao fechar).
 * `?storage=indexeddb|memory` força uma opção (testes e diagnóstico).
 */
export async function openProjectStore(): Promise<{ store: BlobStore; kind: StorageKind }> {
  const forced = new URLSearchParams(location.search).get('storage');
  const canOpfs =
    typeof navigator.storage?.getDirectory === 'function' &&
    typeof FileSystemFileHandle !== 'undefined' &&
    'createWritable' in FileSystemFileHandle.prototype;
  if (canOpfs && (!forced || forced === 'opfs')) {
    const store = await OpfsStore.open().catch(() => null);
    if (store && (await works(store))) return { store, kind: 'opfs' };
  }
  if (typeof indexedDB !== 'undefined' && forced !== 'memory') {
    const store = await IdbStore.open().catch(() => null);
    if (store && (await works(store))) return { store, kind: 'indexeddb' };
  }
  return { store: new MemStore(), kind: 'memory' };
}

/** Pede ao navegador para não apagar os dados sob pressão de espaço (sem prompt no Chrome). */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
