import type { EditorState } from '@codemirror/state';

/**
 * Guarda o estado do editor (desfazer, cursor, dobras) de cada arquivo aberto, para que
 * trocar de arquivo e voltar não perca nada. LRU com limite de entradas.
 */
export class EditorStateCache {
  private readonly states = new Map<string, EditorState>();

  constructor(private readonly limit = 40) {}

  put(key: string, state: EditorState): void {
    this.states.delete(key);
    this.states.set(key, state);
    while (this.states.size > this.limit) {
      const oldest = this.states.keys().next().value;
      if (oldest === undefined) break;
      this.states.delete(oldest);
    }
  }

  /** Estado salvo, mas só se o texto ainda for o atual (o arquivo pode ter mudado fora). */
  take(key: string, currentText: string): EditorState | undefined {
    const state = this.states.get(key);
    if (!state) return undefined;
    this.states.delete(key);
    return state.doc.toString() === currentText ? state : undefined;
  }
}
