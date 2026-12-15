import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, test } from 'vitest';
import { insertSnippetSpec, wrapWithEnvironmentSpec } from './commands';

const run = (
  doc: string,
  from: number,
  to: number,
  f: (s: EditorState) => ReturnType<typeof wrapWithEnvironmentSpec>,
) => {
  const state = EditorState.create({ doc, selection: EditorSelection.single(from, to) });
  const next = state.update(f(state)).state;
  return { doc: next.doc.toString(), head: next.selection.main.head };
};

describe('wrapWithEnvironmentSpec', () => {
  test('turns selected lines into list items', () => {
    const { doc } = run('um\ndois', 0, 7, (s) => wrapWithEnvironmentSpec(s, 'itemize'));
    expect(doc).toBe('\\begin{itemize}\n  \\item um\n  \\item dois\n\\end{itemize}');
  });

  test('an empty selection gives an environment with the cursor inside', () => {
    const { doc, head } = run('', 0, 0, (s) => wrapWithEnvironmentSpec(s, 'enumerate'));
    expect(doc).toBe('\\begin{enumerate}\n  \\item \n\\end{enumerate}');
    expect(doc.slice(0, head)).toBe('\\begin{enumerate}\n  \\item ');
  });

  test('a generic environment keeps the selected text as its body', () => {
    const { doc } = run('x = 1', 0, 5, (s) => wrapWithEnvironmentSpec(s, 'equation'));
    expect(doc).toBe('\\begin{equation}\nx = 1\n\\end{equation}');
  });
});

describe('insertSnippetSpec', () => {
  test('replaces the selection and positions the cursor', () => {
    const { doc, head } = run('abc', 1, 2, (s) => insertSnippetSpec(s, '$$', 1));
    expect(doc).toBe('a$$c');
    expect(head).toBe(2);
  });
});
