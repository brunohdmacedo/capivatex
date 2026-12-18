import { MemStore, StoreFs } from './storeFs';

export { buildTree } from './storeFs';

/** Sistema de arquivos só em memória: testes e navegadores sem armazenamento persistente. */
export class MemoryFs extends StoreFs {
  constructor() {
    super(new MemStore());
  }
}
