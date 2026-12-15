import type { FileStat, RawFs } from 'capivatex-core';

/** Erro no formato do Node (`code`), que o isomorphic-git usa para decidir o que fazer. */
function fsError(code: string, path: string): Error {
  return Object.assign(new Error(`${code}: ${path}`), { code });
}

/** O repositório é aberto em "/": "/main.tex" → "main.tex". */
const toRel = (path: string): string => path.replace(/^\/+/, '').replace(/^\.$/, '');

function toStats(stat: FileStat) {
  const isDir = stat.kind === 'dir';
  return {
    type: isDir ? 'dir' : 'file',
    mode: isDir ? 0o40000 : 0o100644,
    size: stat.size,
    ino: 0,
    uid: 0,
    gid: 0,
    dev: 0,
    mtimeMs: stat.mtimeMs,
    ctimeMs: stat.mtimeMs,
    isFile: () => !isDir,
    isDirectory: () => isDir,
    isSymbolicLink: () => false,
  };
}

/** Adapta o `RawFs` de um projeto à API `fs.promises` que o isomorphic-git espera. */
export function gitFs(raw: RawFs, root: string) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const stat = async (path: string) => {
    const s = await raw.stat(root, toRel(path));
    if (!s) throw fsError('ENOENT', path);
    return toStats(s);
  };
  return {
    promises: {
      async readFile(path: string, options?: string | { encoding?: string }) {
        const data = await raw.read(root, toRel(path));
        const encoding = typeof options === 'string' ? options : options?.encoding;
        return encoding === 'utf8' ? decoder.decode(data) : data;
      },
      async writeFile(path: string, data: string | Uint8Array) {
        await raw.write(root, toRel(path), typeof data === 'string' ? encoder.encode(data) : data);
      },
      unlink: (path: string) => raw.remove(root, toRel(path)),
      rmdir: (path: string) => raw.remove(root, toRel(path)),
      mkdir: (path: string) => raw.mkdir(root, toRel(path)),
      readdir: (path: string) => raw.readdir(root, toRel(path)),
      stat,
      lstat: stat,
      async readlink(path: string): Promise<string> {
        throw fsError('ENOTSUP', path);
      },
      async symlink(_target: string, path: string): Promise<void> {
        throw fsError('ENOTSUP', path);
      },
    },
  };
}
