// Decide o que fazer com um arquivo solto no editor: que trecho de LaTeX gerar e onde guardar o arquivo.

import { IMAGE_EXTENSIONS } from './imageFormat';

export type DropKind = 'image' | 'tex' | 'bib' | 'other';

/** Pasta do projeto que recebe as figuras vindas do computador. */
export const FIGURES_DIR = 'figuras';

const IMAGE_EXT = IMAGE_EXTENSIONS;

const extOf = (name: string): string => {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
};

export function dropKind(name: string): DropKind {
  const ext = extOf(name);
  if (IMAGE_EXT.includes(ext)) return 'image';
  if (ext === 'tex') return 'tex';
  if (ext === 'bib') return 'bib';
  return 'other';
}

/** Caminho dentro do projeto onde o arquivo solto é salvo (pasta, nome). */
export function dropTarget(name: string): { dir: string; name: string } {
  const kind = dropKind(name);
  // Espaços em nomes quebram \includegraphics/\input; trocam por "_".
  return { dir: kind === 'image' ? FIGURES_DIR : '', name: name.replace(/\s+/g, '_') };
}

/** Trecho LaTeX que referencia o arquivo (`null` quando não há o que inserir, como num .bib). */
export function snippetForFile(path: string): string | null {
  const clean = path.replace(/\\/g, '/').replace(/^\.?\//, '');
  switch (dropKind(clean)) {
    case 'image':
      return figureEnvironment(clean);
    case 'tex':
      return `\\input{${clean.replace(/\.tex$/i, '')}}`;
    default:
      return null;
  }
}

/** Figura completa (ambiente figure) com legenda, rótulo e fonte, para toda imagem inserida no texto. */
export function figureEnvironment(path: string): string {
  const clean = path.replace(/\\/g, '/').replace(/^\.?\//, '');
  const base = clean.slice(clean.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
  const key =
    base
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'figura';
  return [
    '\\begin{figure}[htbp]',
    '  \\centering',
    `  \\includegraphics[width=0.9\\linewidth]{${clean}}`,
    '  \\caption{Título}',
    `  \\label{fig:${key}}`,
    '  \\par\\footnotesize Fonte: …',
    '\\end{figure}',
  ].join('\n');
}

/** Tipo MIME de uma figura da galeria arrastada para o editor (carrega o id da figura). */
export const FIGURE_MIME = 'application/x-capivatex-figure';
/** Tipo MIME de um item da árvore de arquivos (caminho no projeto). */
export const TREE_PATH_MIME = 'application/x-capivatex-path';
