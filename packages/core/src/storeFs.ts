import { isSafeRelativePath, isWithin } from './paths';
import type { NewProjectFile, ProjectFs } from './platform';
import type { FileNode, ProjectSummary, TrashedProject } from './types';
import { unzipProject } from './zip';

/**
 * Armazenamento chave → bytes. As chaves são "projeto/caminho/relativo". Implementado em
 * memória (testes), OPFS e IndexedDB (versão web).
 */
export interface BlobStore {
  /** Todas as chaves que começam com `prefix`. */
  keys(prefix: string): Promise<string[]>;
  get(key: string): Promise<Uint8Array | undefined>;
  put(key: string, data: Uint8Array): Promise<void>;
  delete(key: string): Promise<void>;
}

export class MemStore implements BlobStore {
  private readonly map = new Map<string, Uint8Array>();
  async keys(prefix: string) {
    return [...this.map.keys()].filter((k) => k.startsWith(prefix));
  }
  async get(key: string) {
    return this.map.get(key);
  }
  async put(key: string, data: Uint8Array) {
    this.map.set(key, data);
  }
  async delete(key: string) {
    this.map.delete(key);
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Pasta interna (saída da compilação, marcador do projeto); não aparece na árvore. */
export const INTERNAL_DIR = '.capivatex';
const TRASH_DIR = '.lixeira';
const MARKER = `${INTERNAL_DIR}/project`;
/** Única área interna em que o app grava (saída da compilação). */
const BUILD_PREFIX = `${INTERNAL_DIR}/build/`;

/** Repositório Git do projeto: oculto na árvore, acessível só pelo `RawFs`. */
export const GIT_DIR = '.git';

const isInternal = (relPath: string): boolean => relPath.split('/').includes(INTERNAL_DIR);

/** Cópia só quando `data` é uma fatia: o IndexedDB guardaria o buffer inteiro por trás dela. */
const own = (data: Uint8Array): Uint8Array =>
  data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? data : data.slice();

const DEFAULT_FILES: NewProjectFile[] = [
  {
    path: 'main.tex',
    content: '\\documentclass{article}\n\\begin{document}\nOlá, CapivaTeX!\n\\end{document}\n',
  },
];

/** Monta a árvore a partir dos caminhos ("pasta/arquivo"); pastas vazias usam ".keep". */
export function buildTree(paths: string[]): FileNode[] {
  const root: FileNode[] = [];
  const dirs = new Map<string, FileNode[]>([['', root]]);
  const ensureDir = (dir: string): FileNode[] => {
    const existing = dirs.get(dir);
    if (existing) return existing;
    const i = dir.lastIndexOf('/');
    const parent = ensureDir(i < 0 ? '' : dir.slice(0, i));
    const children: FileNode[] = [];
    parent.push({ name: dir.slice(i + 1), path: dir, kind: 'dir', children });
    dirs.set(dir, children);
    return children;
  };
  for (const path of [...paths].sort()) {
    const i = path.lastIndexOf('/');
    const dir = i < 0 ? '' : path.slice(0, i);
    const siblings = ensureDir(dir);
    const name = path.slice(i + 1);
    if (name !== '.keep') siblings.push({ name, path, kind: 'file' });
  }
  const sort = (nodes: FileNode[]) => {
    nodes.sort((a, b) =>
      a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1,
    );
    nodes.forEach((n) => n.children && sort(n.children));
  };
  sort(root);
  return root;
}

const isValidProjectName = (name: string): boolean =>
  name.length > 0 &&
  [...name].length <= 80 &&
  !name.startsWith('.') &&
  /^[\p{L}\p{N} _.-]+$/u.test(name);

/** Sistema de arquivos de projetos sobre um `BlobStore` (web e testes). */
export class StoreFs implements ProjectFs {
  constructor(private readonly store: BlobStore) {}

  private key(root: string, rel: string): string {
    return `${root}/${rel}`;
  }

  /** Caminho seguro e fora da pasta interna (a não ser que `internal` permita). */
  private checkPath(relPath: string, internal: 'deny' | 'read' | 'build' = 'deny'): void {
    const allowed =
      isSafeRelativePath(relPath) &&
      (!isInternal(relPath) ||
        internal === 'read' ||
        (internal === 'build' && relPath.startsWith(BUILD_PREFIX)));
    if (!allowed) throw new Error(`Caminho não permitido: ${relPath}`);
  }

  /** Recusa criar `relPath` se ele já existe ou se uma pasta do caminho é, na verdade, um arquivo. */
  private async assertFree(root: string, relPath: string): Promise<void> {
    const paths = await this.paths(root);
    const files = new Set(paths);
    const parts = relPath.split('/');
    const blockedBy = parts.slice(0, -1).find((_, i) => files.has(parts.slice(0, i + 1).join('/')));
    if (blockedBy !== undefined || paths.some((p) => isWithin(p, relPath))) {
      throw new Error(`Já existe: ${relPath}`);
    }
  }

  /** Grava os arquivos e só então o marcador: um projeto pela metade não aparece na lista. */
  private async fillProject(root: string, files: [string, Uint8Array][]): Promise<void> {
    try {
      for (const [path, data] of files) await this.store.put(this.key(root, path), own(data));
      await this.store.put(this.key(root, MARKER), encoder.encode(String(Date.now())));
    } catch (err) {
      await this.deleteProject(root).catch(() => undefined);
      throw err;
    }
  }

  /** Caminhos relativos do projeto (inclui os internos). */
  private async paths(root: string): Promise<string[]> {
    const prefix = `${root}/`;
    const keys = await this.store.keys(prefix);
    if (keys.length === 0) throw new Error(`Projeto não encontrado: ${root}`);
    return keys.map((k) => k.slice(prefix.length));
  }

  private async newProject(name: string): Promise<string> {
    const root = name.trim();
    if (!isValidProjectName(root)) throw new Error(`Nome inválido: ${name}`);
    const taken = (await this.listProjects()).some(
      (p) => p.root.toLowerCase() === root.toLowerCase(),
    );
    // Restos de uma criação que falhou (arquivos sem marcador) também ocupam o nome.
    if (taken || (await this.store.keys(`${root}/`)).length > 0) {
      throw new Error(`Já existe um projeto chamado "${root}".`);
    }
    return root;
  }

  async listProjects(): Promise<ProjectSummary[]> {
    // Só marcadores na raiz do projeto: "P/x/.capivatex/project" não é um projeto.
    const markers = (await this.store.keys('')).filter((k) => k.endsWith(`/${MARKER}`));
    return markers
      .map((k) => k.slice(0, -MARKER.length - 1))
      .filter((root) => !root.includes('/'))
      .sort((a, b) => a.localeCompare(b))
      .map((root) => ({ name: root, root }));
  }

  async createProject(name: string, initial?: NewProjectFile[]): Promise<ProjectSummary> {
    const files = initial ?? DEFAULT_FILES;
    files.forEach((f) => this.checkPath(f.path));
    const root = await this.newProject(name);
    await this.fillProject(
      root,
      files.map((f) => [f.path, encoder.encode(f.content)]),
    );
    return { name: root, root };
  }

  async importZip(name: string, zip: Uint8Array): Promise<ProjectSummary> {
    const entries = unzipProject(zip).filter((e) => !isInternal(e.path));
    const root = await this.newProject(name);
    await this.fillProject(
      root,
      entries.map((e) => [e.path, e.data]),
    );
    return { name: root, root };
  }

  async pickProjectFolder(): Promise<ProjectSummary | null> {
    return null;
  }

  async listTree(root: string): Promise<FileNode[]> {
    const visible = (await this.paths(root)).filter(
      (p) => !isWithin(p, INTERNAL_DIR) && !isWithin(p, GIT_DIR),
    );
    return buildTree(visible);
  }

  async readText(root: string, relPath: string): Promise<string> {
    return decoder.decode(await this.readBinary(root, relPath));
  }

  async readBinary(root: string, relPath: string): Promise<Uint8Array> {
    this.checkPath(relPath, 'read');
    const data = await this.store.get(this.key(root, relPath));
    if (data === undefined) throw new Error(`Arquivo não encontrado: ${relPath}`);
    return data;
  }

  async writeText(root: string, relPath: string, content: string): Promise<void> {
    this.checkPath(relPath);
    await this.paths(root);
    await this.store.put(this.key(root, relPath), encoder.encode(content));
  }

  async writeBinary(root: string, relPath: string, data: Uint8Array, overwrite = false) {
    this.checkPath(relPath, 'build');
    if (overwrite) {
      // Projeto apagado durante a compilação: não recria arquivos órfãos.
      const paths = await this.paths(root);
      if (paths.some((p) => p !== relPath && isWithin(p, relPath))) {
        throw new Error(`Já existe uma pasta com esse nome: ${relPath}`);
      }
    } else {
      await this.assertFree(root, relPath);
    }
    await this.store.put(this.key(root, relPath), data.slice());
  }

  async createFile(root: string, relPath: string): Promise<void> {
    this.checkPath(relPath);
    await this.assertFree(root, relPath);
    await this.store.put(this.key(root, relPath), new Uint8Array());
  }

  async createDir(root: string, relPath: string): Promise<void> {
    this.checkPath(relPath);
    await this.assertFree(root, relPath);
    await this.store.put(this.key(root, `${relPath}/.keep`), new Uint8Array());
  }

  async rename(root: string, from: string, to: string): Promise<void> {
    this.checkPath(from);
    this.checkPath(to);
    const paths = await this.paths(root);
    const moving = paths.filter((p) => isWithin(p, from));
    if (moving.length === 0) throw new Error(`Não encontrado: ${from}`);
    // Mesmo nome com outra caixa ("Main.tex" → "main.tex") não é conflito.
    const files = new Set(paths);
    const parts = to.split('/');
    const parentIsFile = parts
      .slice(0, -1)
      .some((_, i) => files.has(parts.slice(0, i + 1).join('/')));
    const conflict = paths.some((p) => isWithin(p, to) && !isWithin(p, from));
    if (conflict || parentIsFile) throw new Error(`Já existe: ${to}`);
    if (isWithin(to, from))
      throw new Error('Não é possível mover uma pasta para dentro dela mesma.');
    // Copia tudo antes de apagar: uma falha no meio não perde arquivos.
    for (const path of moving) {
      const data = await this.store.get(this.key(root, path));
      if (data) await this.store.put(this.key(root, to + path.slice(from.length)), data);
    }
    for (const path of moving) await this.store.delete(this.key(root, path));
  }

  async remove(root: string, relPath: string): Promise<void> {
    this.checkPath(relPath);
    for (const path of await this.paths(root)) {
      if (isWithin(path, relPath)) await this.store.delete(this.key(root, path));
    }
  }

  /** "Caminho absoluto" na web: "projeto/relativo" (como os caminhos do compilador). */
  async readBinaryAbsolute(absPath: string): Promise<Uint8Array> {
    const i = absPath.indexOf('/');
    if (i < 0) throw new Error(`Caminho inválido: ${absPath}`);
    return this.readBinary(absPath.slice(0, i), absPath.slice(i + 1));
  }

  /** Move o projeto para a lixeira: as mesmas chaves, sob `.lixeira/<instante>/`. */
  async trashProject(root: string): Promise<void> {
    const keys = await this.store.keys(`${root}/`);
    if (keys.length === 0) throw new Error(`Projeto não encontrado: ${root}`);
    const stamp = Date.now();
    for (const key of keys) {
      const data = await this.store.get(key);
      if (data) await this.store.put(`${TRASH_DIR}/${stamp}/${key}`, data);
    }
    // O marcador sai por último: se algo falhar antes, o projeto continua na lista.
    for (const key of keys.filter((k) => !k.endsWith(`/${MARKER}`))) await this.store.delete(key);
    await this.store.delete(this.key(root, MARKER));
  }

  async listTrash(): Promise<TrashedProject[]> {
    const seen = new Map<string, TrashedProject>();
    for (const key of await this.store.keys(`${TRASH_DIR}/`)) {
      const m = /^\.lixeira\/(\d+)\/([^/]+)\//.exec(key);
      if (m)
        seen.set(`${m[1]}/${m[2]}`, {
          id: `${m[1]}/${m[2]}`,
          name: m[2]!,
          deletedMs: Number(m[1]),
        });
    }
    return [...seen.values()].sort((a, b) => b.deletedMs - a.deletedMs);
  }

  private trashKeys(id: string): Promise<string[]> {
    if (!/^\d+\/[^/]+$/.test(id)) throw new Error(`Item da lixeira inválido: ${id}`);
    return this.store.keys(`${TRASH_DIR}/${id}/`);
  }

  async restoreProject(id: string): Promise<ProjectSummary> {
    const keys = await this.trashKeys(id);
    if (keys.length === 0) throw new Error('Esse projeto não está mais na lixeira.');
    const original = id.split('/')[1]!;
    const taken = new Set((await this.listProjects()).map((p) => p.root.toLowerCase()));
    let name = original;
    for (
      let n = 1;
      taken.has(name.toLowerCase()) || (await this.store.keys(`${name}/`)).length;
      n++
    )
      name = `${original} (restaurado${n > 1 ? ` ${n}` : ''})`;
    const prefix = `${TRASH_DIR}/${id}/`;
    for (const key of keys.filter((k) => !k.endsWith(`/${MARKER}`))) {
      const data = await this.store.get(key);
      if (data) await this.store.put(`${name}/${key.slice(prefix.length)}`, data);
    }
    // O marcador entra por último: o projeto só reaparece inteiro.
    await this.store.put(this.key(name, MARKER), encoder.encode(String(Date.now())));
    for (const key of keys) await this.store.delete(key);
    return { name, root: name };
  }

  async purgeTrashed(id: string): Promise<void> {
    for (const key of await this.trashKeys(id)) await this.store.delete(key);
  }

  /** Apaga o projeto inteiro (usado pela web; o desktop usa a lixeira). */
  async deleteProject(root: string): Promise<void> {
    for (const key of await this.store.keys(`${root}/`)) await this.store.delete(key);
  }
}
