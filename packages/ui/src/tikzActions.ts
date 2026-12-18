import { joinPath, validateFileName, type FileNode, type Platform } from 'capivatex-core';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

/** Pasta do projeto onde ficam as figuras salvas (cada uma um .tex com `\input`). */
export const TIKZ_DIR = 'figuras';

export interface TikzInsertRequest {
  /** Muda a cada pedido; o editor atende cada número uma vez. */
  n: number;
  text: string;
  /** Linhas de preâmbulo a garantir antes de \begin{document}. */
  preamble: string[];
}

export interface TikzState {
  insert: TikzInsertRequest | null;
}
export const INITIAL_TIKZ: TikzState = { insert: null };

export interface TikzActions {
  /** Pede ao editor para inserir a figura no cursor (e o preâmbulo, se faltar). */
  tikzInsert(code: string, preamble: string[]): void;
  tikzInsertDone(): void;
  /** Figuras salvas no projeto (nomes sem extensão). */
  tikzLibrary(): string[];
  tikzSave(name: string, code: string): Promise<boolean>;
  tikzRead(name: string): Promise<string | null>;
  tikzRemove(name: string): Promise<boolean>;
}

const figureFiles = (tree: FileNode[]): FileNode[] =>
  (tree.find((n) => n.kind === 'dir' && n.name === TIKZ_DIR)?.children ?? []).filter(
    (n) => n.kind === 'file' && n.name.endsWith('.tex'),
  );

export function createTikzActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): TikzActions {
  const pathOf = (name: string): string => joinPath(TIKZ_DIR, `${name}.tex`);
  return {
    tikzInsert(text, preamble) {
      set({ tikz: { insert: { n: (get().tikz.insert?.n ?? 0) + 1, text, preamble } } });
    },
    tikzInsertDone() {
      const cur = get().tikz.insert;
      if (cur) set({ tikz: { insert: null } });
    },
    tikzLibrary: () => figureFiles(get().tree).map((n) => n.name.slice(0, -4)),
    async tikzSave(name, code) {
      const project = get().project;
      if (!project) return false;
      const problem = validateFileName(name);
      if (problem) {
        fail(new Error('Nome inválido para a figura.'));
        return false;
      }
      try {
        if (!get().tree.some((n) => n.kind === 'dir' && n.name === TIKZ_DIR))
          await platform.fs.createDir(project.root, TIKZ_DIR);
        await platform.fs.writeText(project.root, pathOf(name), `${code}\n`);
        await get().refreshTree();
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    async tikzRead(name) {
      const project = get().project;
      if (!project) return null;
      try {
        return await platform.fs.readText(project.root, pathOf(name));
      } catch (e) {
        fail(e);
        return null;
      }
    },
    async tikzRemove(name) {
      const project = get().project;
      if (!project) return false;
      try {
        await platform.fs.remove(project.root, pathOf(name));
        await get().refreshTree();
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
  };
}
