import type { FileNode } from 'capivatex-core';

export interface FolderSummary {
  name: string;
  files: number;
}

export interface ProjectOverview {
  files: number;
  dirs: number;
  texFiles: number;
  /** Arquivo principal provável: `main.tex` na raiz ou o primeiro .tex da raiz. */
  mainFile: string | null;
  /** Pastas da raiz com a quantidade de arquivos que contêm (subpastas incluídas). */
  folders: FolderSummary[];
  /** Arquivos soltos na raiz. */
  rootFiles: number;
}

const countFiles = (nodes: FileNode[]): number =>
  nodes.reduce((sum, n) => sum + (n.kind === 'file' ? 1 : countFiles(n.children ?? [])), 0);

const countDirs = (nodes: FileNode[]): number =>
  nodes.reduce((sum, n) => sum + (n.kind === 'dir' ? 1 + countDirs(n.children ?? []) : 0), 0);

const flatten = (nodes: FileNode[]): FileNode[] =>
  nodes.flatMap((n) => (n.kind === 'file' ? [n] : flatten(n.children ?? [])));

/** Resumo da árvore de um projeto para a página inicial. */
export function summarizeTree(tree: FileNode[]): ProjectOverview {
  const rootTex = tree.filter((n) => n.kind === 'file' && /\.tex$/i.test(n.name));
  const main = rootTex.find((n) => n.name.toLowerCase() === 'main.tex') ?? rootTex[0];
  return {
    files: countFiles(tree),
    dirs: countDirs(tree),
    texFiles: flatten(tree).filter((n) => /\.tex$/i.test(n.name)).length,
    mainFile: main?.path ?? null,
    folders: tree
      .filter((n) => n.kind === 'dir')
      .map((n) => ({ name: n.name, files: countFiles(n.children ?? []) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    rootFiles: tree.filter((n) => n.kind === 'file').length,
  };
}
