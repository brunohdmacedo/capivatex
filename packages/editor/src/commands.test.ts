import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, test } from 'vitest';
import { wrapWithCommandSpec } from './commands';

const apply = (doc: string, from: number, to: number, cmd: string) => {
  const state = EditorState.create({ doc, selection: EditorSelection.single(from, to) });
  const next = state.update(wrapWithCommandSpec(state, cmd)).state;
  return { doc: next.doc.toString(), sel: next.selection.main };
};

describe('wrapWithCommandSpec', () => {
  test('wraps the selected text and keeps it selected', () => {
    const { doc, sel } = apply('hello world', 6, 11, 'textbf');
    expect(doc).toBe('hello \\textbf{world}');
    expect([sel.from, sel.to]).toEqual([14, 19]);
  });

  test('inserts an empty command and places the cursor inside', () => {
    const { doc, sel } = apply('ab', 1, 1, 'emph');
    expect(doc).toBe('a\\emph{}b');
    expect(sel.empty && sel.head).toBe(7);
  });
});
