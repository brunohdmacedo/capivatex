import { EditorState } from '@codemirror/state';
import { EditorView, type DecorationSet } from '@codemirror/view';
import { describe, expect, test } from 'vitest';
import { marksExtension, setMarks } from './marks';

const ranges = (state: EditorState): Array<[number, number, string]> => {
  const out: Array<[number, number, string]> = [];
  for (const value of state.facet(EditorView.decorations)) {
    if (typeof value === 'function') continue;
    (value as DecorationSet).between(0, state.doc.length, (from, to, deco) => {
      out.push([from, to, String(deco.spec.class)]);
    });
  }
  return out.sort((a, b) => a[0] - b[0]);
};

const make = (doc: string) => EditorState.create({ doc, extensions: [marksExtension()] });

describe('marks', () => {
  test('groups are independent and replaceable', () => {
    let s = make('olá mundo cruel');
    s = s.update({ effects: setMarks('review', [{ from: 4, to: 9, className: 'a' }]) }).state;
    s = s.update({ effects: setMarks('spell', [{ from: 10, to: 15, className: 'b' }]) }).state;
    expect(ranges(s)).toEqual([
      [4, 9, 'a'],
      [10, 15, 'b'],
    ]);
    s = s.update({ effects: setMarks('review', []) }).state;
    expect(ranges(s)).toEqual([[10, 15, 'b']]);
  });

  test('marks follow edits and vanish when their text is deleted', () => {
    let s = make('olá mundo cruel');
    s = s.update({ effects: setMarks('review', [{ from: 4, to: 9, className: 'a' }]) }).state;
    s = s.update({ changes: { from: 0, insert: 'XX' } }).state;
    expect(ranges(s)).toEqual([[6, 11, 'a']]);
    s = s.update({ changes: { from: 6, to: 11 } }).state;
    expect(ranges(s)).toEqual([]);
  });

  test('out-of-range and empty marks are clamped or dropped', () => {
    let s = make('abc');
    s = s.update({
      effects: setMarks('g', [
        { from: 1, to: 99, className: 'x' },
        { from: 2, to: 2, className: 'empty' },
        { from: -5, to: 1, className: 'y' },
      ]),
    }).state;
    expect(ranges(s)).toEqual([
      [0, 1, 'y'],
      [1, 3, 'x'],
    ]);
  });
});
