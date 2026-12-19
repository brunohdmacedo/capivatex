import { TREE_PATH_MIME } from 'capivatex-core';
import { createContext, useContext } from 'react';

/** Edição inline em andamento: criar arquivo/pasta em `dir` ou renomear `path`. */
export type Editing =
  { kind: 'file' | 'dir'; dir: string } | { kind: 'rename'; path: string } | null;

export interface MenuTarget {
  path: string;
  kind: 'file' | 'dir';
  x: number;
  y: number;
}

export interface TreeContext {
  editing: Editing;
  setEditing(e: Editing): void;
  openMenu(target: MenuTarget): void;
  askDelete(path: string): void;
  dragOver: string | null;
  setDragOver(dir: string | null): void;
  dropInto(dir: string, e: React.DragEvent): void;
}

/** Tipo MIME para arrastar itens da própria árvore (diferente de arquivos do sistema). */
export const TREE_MIME = TREE_PATH_MIME;

export const TreeCtx = createContext<TreeContext | null>(null);

export function useTree(): TreeContext {
  const ctx = useContext(TreeCtx);
  if (!ctx) throw new Error('useTree fora de <FileTree>');
  return ctx;
}

/** O arraste carrega algo que a árvore aceita (item interno ou arquivos do sistema)? */
export function acceptsDrag(e: React.DragEvent): boolean {
  const types = [...e.dataTransfer.types];
  return types.includes(TREE_MIME) || types.includes('Files');
}
