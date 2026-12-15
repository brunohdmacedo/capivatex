import { EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

/**
 * Envolve cada seleção com \cmd{...}. Se estiver vazia, insere \cmd{} e põe o cursor dentro.
 * Função pura sobre o estado para ser testável sem DOM.
 */
export function wrapWithCommandSpec(state: EditorState, command: string): TransactionSpec {
  const open = `\\${command}{`;
  return state.changeByRange((range) => {
    const text = state.sliceDoc(range.from, range.to);
    const insert = `${open}${text}}`;
    const anchor = range.from + open.length;
    return {
      changes: { from: range.from, to: range.to, insert },
      range: range.empty
        ? EditorSelection.cursor(anchor)
        : EditorSelection.range(anchor, anchor + text.length),
    };
  });
}

export function wrapWithCommand(command: string) {
  return (view: EditorView): boolean => {
    view.dispatch(
      view.state.update(wrapWithCommandSpec(view.state, command), { userEvent: 'input' }),
    );
    return true;
  };
}

/** Move o cursor para a linha (1-based) e centraliza. */
export function goToLine(view: EditorView, line: number): void {
  const doc = view.state.doc;
  const target = doc.line(Math.min(Math.max(1, line), doc.lines));
  view.dispatch({
    selection: EditorSelection.cursor(target.from),
    scrollIntoView: true,
  });
  view.focus();
}

/**
 * Envolve a seleção em \begin{env} … \end{env} (listas ganham \item). Sem seleção, deixa o cursor
 * dentro do ambiente. Pura sobre o estado, como `wrapWithCommandSpec`.
 */
export function wrapWithEnvironmentSpec(state: EditorState, env: string): TransactionSpec {
  const list = env === 'itemize' || env === 'enumerate';
  return state.changeByRange((range) => {
    const body = state.sliceDoc(range.from, range.to);
    const inner = list
      ? body.trim()
        ? body
            .split('\n')
            .map((l) => (l.trim() ? `  \\item ${l.trim()}` : l))
            .join('\n')
        : '  \\item '
      : body || '  ';
    const head = `\\begin{${env}}\n`;
    const insert = `${head}${inner}\n\\end{${env}}`;
    const cursor = range.from + head.length + inner.length;
    return {
      changes: { from: range.from, to: range.to, insert },
      range: EditorSelection.cursor(cursor),
    };
  });
}

export function wrapWithEnvironment(env: string) {
  return (view: EditorView): boolean => {
    view.dispatch(
      view.state.update(wrapWithEnvironmentSpec(view.state, env), { userEvent: 'input' }),
    );
    return true;
  };
}

/** Insere `text` na seleção; o cursor fica `cursorBack` caracteres antes do fim do texto inserido. */
export function insertSnippetSpec(
  state: EditorState,
  text: string,
  cursorBack = 0,
): TransactionSpec {
  return state.changeByRange((range) => ({
    changes: { from: range.from, to: range.to, insert: text },
    range: EditorSelection.cursor(range.from + text.length - cursorBack),
  }));
}

export function insertSnippet(text: string, cursorBack = 0) {
  return (view: EditorView): boolean => {
    view.dispatch(
      view.state.update(insertSnippetSpec(view.state, text, cursorBack), { userEvent: 'input' }),
    );
    return true;
  };
}
