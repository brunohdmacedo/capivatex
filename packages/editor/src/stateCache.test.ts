import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, test } from 'vitest';
import { EditorStateCache } from './stateCache';

const at = (doc: string, cursor: number) =>
  EditorState.create({ doc, selection: EditorSelection.cursor(cursor) });

describe('EditorStateCache', () => {
  test('restores cursor and history for an unchanged file', () => {
    const cache = new EditorStateCache();
    cache.put('a.tex', at('hello world', 5));
    expect(cache.take('a.tex', 'hello world')?.selection.main.head).toBe(5);
  });

  test('discards a saved state when the file content changed meanwhile', () => {
    const cache = new EditorStateCache();
    cache.put('a.tex', at('old', 1));
    expect(cache.take('a.tex', 'new')).toBeUndefined();
  });

  test('evicts the least recently used file over the limit', () => {
    const cache = new EditorStateCache(2);
    cache.put('a', at('a', 0));
    cache.put('b', at('b', 0));
    cache.put('a', at('a', 1)); // "a" passa a ser o mais recente
    cache.put('c', at('c', 0));
    expect(cache.take('b', 'b')).toBeUndefined();
    expect(cache.take('a', 'a')?.selection.main.head).toBe(1);
  });
});

describe('reconfiguring a restored state', () => {
  test('keeps undo history when the whole configuration is replaced', async () => {
    const { history, undo } = await import('@codemirror/commands');
    const { StateEffect } = await import('@codemirror/state');
    let state = EditorState.create({ doc: 'a', extensions: [history()] });
    state = state.update({ changes: { from: 1, insert: 'b' } }).state;
    state = state.update({ effects: StateEffect.reconfigure.of([history()]) }).state;
    let next = state;
    undo({ state, dispatch: (tr) => (next = tr.state) });
    expect(next.doc.toString()).toBe('a');
  });
});
