import { closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  toggleComment,
} from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
  defaultHighlightStyle,
} from '@codemirror/language';
import { lintKeymap } from '@codemirror/lint';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';
import { latex } from 'codemirror-lang-latex';
import { EMPTY_INDEX } from 'capivatex-core';
import type { ProjectIndex } from 'capivatex-core';
import type { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next';
import { wrapWithCommand } from './commands';
import { completionsExtension } from './completions';
import { dropExtension, type EditorDropHandler } from './drop';
import { marksExtension } from './marks';
import { mathHover } from './mathPreview';
import { spellCompartment, spellExtension } from './spell';

/** Edição em conjunto: o texto compartilhado e a presença (cursores) dos colegas. */
export interface CollabBinding {
  ytext: Y.Text;
  awareness: Awareness;
}

export interface EditorCallbacks {
  onSave?: () => void;
  onCompile?: () => void;
  /** Busca direta SyncTeX a partir da linha do cursor (1-based). */
  onSyncToPdf?: (line: number) => void;
}

export const themeCompartment = new Compartment();
export const fontCompartment = new Compartment();

export function themeExtension(dark: boolean): Extension {
  return dark ? oneDark : syntaxHighlighting(defaultHighlightStyle, { fallback: true });
}

export function fontExtension(fontSize: number, fontFamily?: string): Extension {
  return EditorView.theme({
    '&': { fontSize: `${fontSize}px`, height: '100%' },
    '.cm-scroller': {
      fontFamily: fontFamily ?? "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
      lineHeight: '1.6',
    },
  });
}

/** Atalhos no estilo Overleaf. */
function capivatexKeymap(cb: EditorCallbacks) {
  const run = (fn?: () => void) => () => {
    fn?.();
    return true;
  };
  return keymap.of([
    { key: 'Mod-s', run: run(cb.onSave), preventDefault: true },
    { key: 'Mod-Enter', run: run(cb.onCompile), preventDefault: true },
    {
      key: 'Mod-Alt-j',
      run: (view) => {
        cb.onSyncToPdf?.(view.state.doc.lineAt(view.state.selection.main.head).number);
        return true;
      },
      preventDefault: true,
    },
    { key: 'Mod-b', run: wrapWithCommand('textbf') },
    { key: 'Mod-i', run: wrapWithCommand('textit') },
    { key: 'Mod-/', run: toggleComment },
  ]);
}

export function createExtensions(opts: {
  dark: boolean;
  fontSize: number;
  spellLang?: string | null;
  collab?: CollabBinding | null;
  /** Rótulos, referências e arquivos do projeto, para as sugestões. */
  getProjectIndex?: () => ProjectIndex;
  /** Atende o que for solto no editor (figura da galeria, arquivo da árvore ou do computador). */
  onDrop?: EditorDropHandler;
  callbacks: EditorCallbacks;
  onDocChange?: (doc: string) => void;
}): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    // Em colaboração, desfazer é do Yjs (só desfaz o que você digitou, não o dos colegas).
    ...(opts.collab ? [] : [history()]),
    foldGutter(),
    drawSelection(),
    dropCursor(),
    dropExtension(opts.onDrop),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    completionsExtension(opts.getProjectIndex ?? (() => EMPTY_INDEX)),
    rectangularSelection(),
    crosshairCursor(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({ top: true }),
    EditorView.lineWrapping,
    latex({
      autoCloseTags: true,
      enableLinting: true,
      enableTooltips: true,
      enableAutocomplete: false,
    }),
    capivatexKeymap(opts.callbacks),
    marksExtension(),
    mathHover,
    spellCompartment.of(spellExtension(opts.spellLang ?? null)),
    keymap.of([
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...(opts.collab ? yUndoManagerKeymap : historyKeymap),
      ...foldKeymap,
      ...completionKeymap,
      ...lintKeymap,
      indentWithTab,
    ]),
    themeCompartment.of(themeExtension(opts.dark)),
    fontCompartment.of(fontExtension(opts.fontSize)),
    ...(opts.collab
      ? [
          yCollab(opts.collab.ytext, opts.collab.awareness, {
            undoManager: new Y.UndoManager(opts.collab.ytext),
          }),
        ]
      : []),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) opts.onDocChange?.(u.state.doc.toString());
    }),
  ];
}
