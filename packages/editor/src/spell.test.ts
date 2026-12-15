import { EditorState } from '@codemirror/state';
import { EditorView, type DecorationSet } from '@codemirror/view';
import { describe, expect, test } from 'vitest';
import { spellExtension } from './spell';

const attrs = (state: EditorState) => {
  const out: Record<string, string> = {};
  for (const a of state.facet(EditorView.contentAttributes)) {
    if (typeof a !== 'function') Object.assign(out, a);
  }
  return out;
};

const ignoredText = (state: EditorState): string[] => {
  const out: string[] = [];
  for (const value of state.facet(EditorView.decorations)) {
    if (typeof value === 'function') continue;
    (value as DecorationSet).between(0, state.doc.length, (from, to) => {
      out.push(state.sliceDoc(from, to));
    });
  }
  return out;
};

describe('spellExtension', () => {
  test('turns native spellcheck off when no language is given', () => {
    const state = EditorState.create({ doc: '\\textbf{x}', extensions: [spellExtension(null)] });
    expect(attrs(state)).toEqual({ spellcheck: 'false' });
    expect(ignoredText(state)).toEqual([]);
  });

  test('turns it on with the language and excludes commands, math and comments', () => {
    const doc = 'Olá \\textbf{mundo} $x^2$ % nota\nfim';
    const state = EditorState.create({ doc, extensions: [spellExtension('pt-BR')] });
    expect(attrs(state)).toMatchObject({ spellcheck: 'true', lang: 'pt-BR' });
    expect(ignoredText(state)).toEqual(['\\textbf', '$x^2$', '% nota']);
  });

  test('recomputes the excluded ranges when the document changes', () => {
    let state = EditorState.create({ doc: 'texto', extensions: [spellExtension('en-US')] });
    state = state.update({ changes: { from: 5, insert: ' \\emph{x}' } }).state;
    expect(ignoredText(state)).toEqual(['\\emph']);
  });
});
