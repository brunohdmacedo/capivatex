import { describe, expect, test } from 'vitest';
import { collapseDiff, compareFiles, diffLines, diffStats } from './diff';

const apply = (lines: ReturnType<typeof diffLines>, side: 'old' | 'new') =>
  lines
    .filter((l) => (side === 'old' ? l.kind !== 'add' : l.kind !== 'del'))
    .map((l) => l.text)
    .join('\n');

describe('diffLines', () => {
  test('identical texts have no changes', () => {
    const lines = diffLines('a\nb\nc', 'a\nb\nc');
    expect(lines.every((l) => l.kind === 'same')).toBe(true);
    expect(lines.map((l) => l.oldNo)).toEqual([1, 2, 3]);
  });

  test('detects an inserted, a removed and a changed line with line numbers', () => {
    const lines = diffLines('a\nb\nc\nd', 'a\nB\nc\nd\ne');
    expect(diffStats(lines)).toEqual({ added: 2, removed: 1 });
    expect(lines.find((l) => l.kind === 'del')).toMatchObject({ text: 'b', oldNo: 2 });
    expect(lines.find((l) => l.text === 'B')).toMatchObject({ kind: 'add', newNo: 2 });
    expect(lines.find((l) => l.text === 'e')).toMatchObject({ kind: 'add', newNo: 5 });
  });

  test('handles empty sides and CRLF', () => {
    expect(diffStats(diffLines('', 'x\ny'))).toEqual({ added: 2, removed: 0 });
    expect(diffStats(diffLines('x\ny', ''))).toEqual({ added: 0, removed: 2 });
    expect(diffStats(diffLines('a\r\nb', 'a\nb'))).toEqual({ added: 0, removed: 0 });
    expect(diffLines('', '')).toEqual([]);
  });

  test('is a faithful edit script on random inputs (round trip)', () => {
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const words = ['\\section{A}', 'texto', '', '$x^2$', '\\begin{itemize}', 'fim'];
    const make = () =>
      Array.from(
        { length: Math.floor(rand() * 40) },
        () => words[Math.floor(rand() * words.length)],
      ).join('\n');
    for (let i = 0; i < 200; i++) {
      const a = make();
      const b = make();
      const lines = diffLines(a, b);
      expect(apply(lines, 'old')).toBe(a);
      expect(apply(lines, 'new')).toBe(b);
    }
  });

  test('stays fast on a large file with a few edits', () => {
    const base = Array.from({ length: 20_000 }, (_, i) => `linha ${i}`);
    const edited = [...base];
    edited[5000] = 'mudou';
    edited.splice(15_000, 0, 'nova');
    const start = Date.now();
    const stats = diffStats(diffLines(base.join('\n'), edited.join('\n')));
    expect(stats).toEqual({ added: 2, removed: 1 });
    expect(Date.now() - start).toBeLessThan(1500);
  });
});

describe('collapseDiff', () => {
  test('keeps context around changes and folds the rest into gaps', () => {
    const a = Array.from({ length: 30 }, (_, i) => `l${i}`);
    const b = [...a];
    b[15] = 'X';
    const hunks = collapseDiff(diffLines(a.join('\n'), b.join('\n')), 2);
    expect(hunks[0]).toEqual({ kind: 'gap', hidden: 13 });
    expect(hunks.filter((h) => h.kind !== 'gap')).toHaveLength(6); // 2 antes, del, add, 2 depois
    expect(hunks.at(-1)).toEqual({ kind: 'gap', hidden: 12 });
  });
});

describe('compareFiles', () => {
  test('reports added, removed and modified files only', () => {
    const out = compareFiles(
      { 'a.tex': 'x', 'b.tex': 'y', 'c.tex': 'same' },
      { 'a.tex': 'x\nz', 'c.tex': 'same', 'd.bib': '@a{}' },
    );
    expect(out.map((f) => [f.path, f.change])).toEqual([
      ['a.tex', 'modified'],
      ['b.tex', 'removed'],
      ['d.bib', 'added'],
    ]);
    expect(out[0]).toMatchObject({ added: 1, removed: 0 });
  });
});
