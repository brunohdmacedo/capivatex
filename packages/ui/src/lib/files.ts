import { formatFromName, type FileNode } from 'capivatex-core';

export function flattenFiles(nodes: FileNode[]): FileNode[] {
  return nodes.flatMap((n) => (n.kind === 'dir' ? flattenFiles(n.children ?? []) : [n]));
}

/** Escolhe o arquivo principal: main.tex na raiz, senão o primeiro .tex da raiz, senão qualquer .tex. */
export function guessMainFile(nodes: FileNode[]): string | null {
  const rootTex = nodes.filter((n) => n.kind === 'file' && n.name.endsWith('.tex'));
  const main = rootTex.find((n) => n.name === 'main.tex') ?? rootTex[0];
  if (main) return main.path;
  return flattenFiles(nodes).find((n) => n.name.endsWith('.tex'))?.path ?? null;
}

export function isTextFile(path: string): boolean {
  return /\.(tex|bib|sty|cls|bst|txt|md|cfg|def|ltx|dtx|ins|csv|lua|json|bbx|cbx)$/i.test(path);
}

/** Figura ou PDF que o visualizador do editor abre (qualquer formato de imagem aceito). */
export const isImageFile = (path: string): boolean => formatFromName(path) !== null;
