import { isSafeRelativePath } from './paths';
import type { FileStat, RawFs } from './platform';
import type { BlobStore } from './storeFs';
import { INTERNAL_DIR } from './storeFs';

/** Marcador de pasta vazia usado pelo `StoreFs`. */
const KEEP = '.keep';

/** FNV-1a de 32 bits: barato e muda com qualquer alteração de conteúdo. */
function contentStamp(data: Uint8Array): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    hash ^= data[i]!;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) + data.length;
}

/**
 * `RawFs` sobre o mesmo armazenamento do `StoreFs` (chaves "projeto/caminho"). Não há
 * pastas de verdade: uma pasta existe se alguma chave começa com ela. Como o armazenamento
 * não guarda datas, o "mtime" é derivado do conteúdo.
 */
export class StoreRawFs implements RawFs {
  constructor(private readonly store: BlobStore) {}

  private check(relPath: string): void {
    const ok =
      relPath === '' || (isSafeRelativePath(relPath) && !relPath.split('/').includes(INTERNAL_DIR));
    if (!ok) throw new Error(`Caminho não permitido: ${relPath}`);
  }

  private key(root: string, relPath: string): string {
    return relPath ? `${root}/${relPath}` : root;
  }

  private async children(root: string, relPath: string): Promise<string[]> {
    const prefix = `${this.key(root, relPath)}/`;
    return (await this.store.keys(prefix)).map((k) => k.slice(prefix.length));
  }

  async stat(root: string, relPath: string): Promise<FileStat | null> {
    this.check(relPath);
    if (relPath) {
      const data = await this.store.get(this.key(root, relPath));
      if (data) return { kind: 'file', size: data.length, mtimeMs: contentStamp(data) };
    }
    const inside = await this.children(root, relPath);
    return inside.length > 0 ? { kind: 'dir', size: 0, mtimeMs: 0 } : null;
  }

  async readdir(root: string, relPath: string): Promise<string[]> {
    this.check(relPath);
    const names = new Set<string>();
    for (const rest of await this.children(root, relPath)) {
      const name = rest.split('/')[0]!;
      if (name !== KEEP && !(relPath === '' && name === INTERNAL_DIR)) names.add(name);
    }
    if (names.size === 0 && !(await this.stat(root, relPath))) {
      throw Object.assign(new Error(`Pasta não encontrada: ${relPath}`), { code: 'ENOENT' });
    }
    return [...names].sort();
  }

  async read(root: string, relPath: string): Promise<Uint8Array> {
    this.check(relPath);
    const data = await this.store.get(this.key(root, relPath));
    if (!data) {
      throw Object.assign(new Error(`Arquivo não encontrado: ${relPath}`), { code: 'ENOENT' });
    }
    return data;
  }

  async write(root: string, relPath: string, data: Uint8Array): Promise<void> {
    this.check(relPath);
    if (!relPath) throw new Error('Caminho vazio.');
    await this.store.put(this.key(root, relPath), data.slice());
    // A pasta deixa de precisar do marcador de "pasta vazia".
    const dir = relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : '';
    if (dir) await this.store.delete(this.key(root, `${dir}/${KEEP}`));
  }

  async mkdir(root: string, relPath: string): Promise<void> {
    this.check(relPath);
    if (!relPath || (await this.stat(root, relPath))) return;
    await this.store.put(this.key(root, `${relPath}/${KEEP}`), new Uint8Array());
  }

  async remove(root: string, relPath: string): Promise<void> {
    this.check(relPath);
    if (!relPath) throw new Error('Não é possível apagar a raiz do projeto.');
    const key = this.key(root, relPath);
    if (await this.store.get(key)) {
      await this.store.delete(key);
      return;
    }
    const inside = await this.children(root, relPath);
    if (inside.some((name) => name !== KEEP)) {
      throw Object.assign(new Error(`Pasta não vazia: ${relPath}`), { code: 'ENOTEMPTY' });
    }
    for (const name of inside) await this.store.delete(`${key}/${name}`);
  }
}
