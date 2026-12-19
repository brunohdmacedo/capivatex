import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';

/** O que foi solto e onde (posição no texto). */
export interface EditorDrop {
  pos: number;
  /** Tipos MIME do arraste (inclui "Files" para arquivos do computador). */
  types: readonly string[];
  getData(type: string): string;
  files: File[];
}

/** Devolve `true` quando tratou o arraste; aí o editor não insere o texto por conta própria. */
export type EditorDropHandler = (drop: EditorDrop, view: EditorView) => boolean;

/** Liga o arraste ao editor: figuras da galeria, itens da árvore e arquivos do computador. */
export function dropExtension(handler: EditorDropHandler | undefined): Extension {
  if (!handler) return [];
  return EditorView.domEventHandlers({
    dragover(event) {
      const types = [...(event.dataTransfer?.types ?? [])];
      if (types.some((t) => t.startsWith('application/x-capivatex-') || t === 'Files')) {
        event.preventDefault();
        return true;
      }
      return false;
    },
    drop(event, view) {
      const dt = event.dataTransfer;
      if (!dt) return false;
      const pos =
        view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
      const handled = handler(
        {
          pos,
          types: [...dt.types],
          getData: (t) => dt.getData(t),
          files: [...dt.files],
        },
        view,
      );
      if (handled) event.preventDefault();
      return handled;
    },
  });
}
