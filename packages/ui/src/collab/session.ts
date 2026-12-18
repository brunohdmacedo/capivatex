import * as Y from 'yjs';
import { isSafeRelativePath, validateFileName } from 'capivatex-core';
import { applyTextDiff } from './textDiff';

export const MAX_COLLAB_FILES = 300;
export const MAX_COLLAB_FILE_CHARS = 2_000_000;
/** Soma de todos os arquivos recebidos: um colega não enche o disco. */
export const MAX_COLLAB_TOTAL_CHARS = 20_000_000;
const COLLAB_EXTENSIONS = /\.(tex|bib|sty|cls|bst|txt|md)$/i;
const LOCAL = 'capivatex-local';

/** Só arquivos de texto em caminhos relativos comuns: um colega nunca escolhe onde gravamos. */
export function isCollabPath(path: string): boolean {
  if (path.length > 240 || !isSafeRelativePath(path) || !COLLAB_EXTENSIONS.test(path)) return false;
  // Cada componente passa pelas mesmas regras de nome do app (Windows: ':', nomes reservados, '.' final…).
  return path.split('/').every((part) => !part.startsWith('.') && validateFileName(part) === null);
}

export interface CollabSessionOptions {
  /** Chamado quando um colega alterou (ou criou) um arquivo. */
  onRemoteChange: (path: string, content: string) => void;
}

/** Os arquivos de texto do projeto como um documento Yjs compartilhado (`files`: caminho → texto). */
export class CollabSession {
  readonly doc = new Y.Doc();
  readonly files = this.doc.getMap<Y.Text>('files');

  constructor(private readonly options: CollabSessionOptions) {
    this.files.observeDeep((events, tx) => {
      if (tx.local) return; // o que o próprio usuário digitou já está no estado do app
      const touched = new Set<string>();
      for (const event of events) {
        if (event.target === this.files) {
          for (const key of event.keys.keys()) touched.add(key);
        } else if (event.path.length > 0) touched.add(String(event.path[0]));
      }
      for (const path of touched) {
        const text = this.files.get(path);
        if (!(text instanceof Y.Text) || !isCollabPath(path) || !this.accepts(path)) continue;
        if (text.length > MAX_COLLAB_FILE_CHARS) continue; // confere o tamanho antes de montar a string
        this.options.onRemoteChange(path, text.toString());
      }
    });
  }

  /** Limites do que vem da rede: quantidade de arquivos e tamanho total (os mais antigos têm prioridade). */
  private accepts(path: string): boolean {
    let count = 0;
    let total = 0;
    for (const [key, value] of this.files) {
      if (!(value instanceof Y.Text) || !isCollabPath(key) || value.length > MAX_COLLAB_FILE_CHARS)
        continue;
      count++;
      total += value.length;
      if (key === path) return count <= MAX_COLLAB_FILES && total <= MAX_COLLAB_TOTAL_CHARS;
    }
    return false;
  }

  text(path: string): Y.Text | undefined {
    const value = isCollabPath(path) ? this.files.get(path) : undefined;
    return value instanceof Y.Text && this.accepts(path) ? value : undefined;
  }

  /** Caminhos aceitos (os outros, vindos da rede, são ignorados). */
  paths(): string[] {
    return [...this.files.keys()].filter((k) => this.text(k)).sort();
  }

  content(path: string): string | undefined {
    return this.text(path)?.toString();
  }

  /** Igualar o compartilhado ao texto local (criar o arquivo se preciso). Devolve se mudou algo. */
  setLocal(path: string, content: string): boolean {
    if (!isCollabPath(path) || content.length > MAX_COLLAB_FILE_CHARS) return false;
    let changed = false;
    this.doc.transact(() => {
      let text = this.files.get(path);
      if (!text) {
        if (this.files.size >= MAX_COLLAB_FILES) return;
        text = new Y.Text();
        this.files.set(path, text);
        changed = true;
      }
      if (applyTextDiff(text, content, LOCAL)) changed = true;
    }, LOCAL);
    return changed;
  }

  destroy(): void {
    this.doc.destroy();
  }
}
