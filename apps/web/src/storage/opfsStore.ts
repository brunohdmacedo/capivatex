import type { BlobStore } from 'capivatex-core';

const ROOT_DIR = 'capivatex-projects';

const notFound = (e: unknown) => e instanceof DOMException && e.name === 'NotFoundError';

/** Projetos no Origin Private File System: arquivos reais, rápidos e fora do alcance de outros sites. */
export class OpfsStore implements BlobStore {
  private constructor(private readonly root: FileSystemDirectoryHandle) {}

  static async open(): Promise<OpfsStore> {
    const origin = await navigator.storage.getDirectory();
    return new OpfsStore(await origin.getDirectoryHandle(ROOT_DIR, { create: true }));
  }

  private async dir(segments: string[], create: boolean): Promise<FileSystemDirectoryHandle> {
    let dir = this.root;
    for (const name of segments) dir = await dir.getDirectoryHandle(name, { create });
    return dir;
  }

  private split(key: string): { dirs: string[]; name: string } {
    const parts = key.split('/');
    return { dirs: parts.slice(0, -1), name: parts[parts.length - 1]! };
  }

  async get(key: string): Promise<Uint8Array | undefined> {
    const { dirs, name } = this.split(key);
    try {
      const handle = await (await this.dir(dirs, false)).getFileHandle(name);
      return new Uint8Array(await (await handle.getFile()).arrayBuffer());
    } catch (e) {
      if (notFound(e) || (e instanceof DOMException && e.name === 'TypeMismatchError'))
        return undefined;
      throw e;
    }
  }

  async put(key: string, data: Uint8Array): Promise<void> {
    const { dirs, name } = this.split(key);
    const handle = await (await this.dir(dirs, true)).getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    try {
      await writable.write(data as Uint8Array<ArrayBuffer>);
    } catch (err) {
      // abort() descarta a gravação sem mascarar o erro original (close() falharia de novo).
      await writable.abort().catch(() => undefined);
      throw err;
    }
    await writable.close();
  }

  async delete(key: string): Promise<void> {
    const { dirs, name } = this.split(key);
    try {
      await (await this.dir(dirs, false)).removeEntry(name);
    } catch (e) {
      if (!notFound(e)) throw e;
      return;
    }
    await this.pruneEmpty(dirs);
  }

  /**
   * Remove pastas que ficaram vazias. Sem isso, uma pasta "figs" vazia impediria criar um
   * arquivo "figs" (no OPFS pasta e arquivo não podem ter o mesmo nome).
   */
  private async pruneEmpty(dirs: string[]): Promise<void> {
    for (let depth = dirs.length; depth > 0; depth--) {
      const parent = await this.dir(dirs.slice(0, depth - 1), false).catch(() => null);
      const child = await parent?.getDirectoryHandle(dirs[depth - 1]!).catch(() => null);
      if (!parent || !child) return;
      for await (const _ of child.keys()) return;
      await parent.removeEntry(dirs[depth - 1]!).catch(() => undefined);
    }
  }

  async keys(prefix: string): Promise<string[]> {
    // Começa da pasta mais funda que o prefixo determina, em vez de varrer tudo.
    const fixed = prefix.slice(0, prefix.lastIndexOf('/') + 1);
    const segments = fixed.split('/').filter(Boolean);
    let start: FileSystemDirectoryHandle;
    try {
      start = await this.dir(segments, false);
    } catch (e) {
      if (notFound(e)) return [];
      throw e;
    }
    const out: string[] = [];
    const walk = async (dir: FileSystemDirectoryHandle, path: string) => {
      for await (const [name, handle] of dir.entries()) {
        const key = path + name;
        if (handle.kind === 'directory') await walk(handle as FileSystemDirectoryHandle, `${key}/`);
        else if (key.startsWith(prefix)) out.push(key);
      }
    };
    await walk(start, fixed);
    return out;
  }
}
