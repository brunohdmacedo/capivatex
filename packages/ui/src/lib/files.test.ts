import { describe, expect, test } from 'vitest';
import type { FileNode } from 'capivatex-core';
import { guessMainFile, isTextFile } from './files';

const f = (path: string): FileNode => ({ name: path.split('/').pop()!, path, kind: 'file' });

describe('guessMainFile', () => {
  test('prefers main.tex at root', () => {
    expect(guessMainFile([f('a.tex'), f('main.tex')])).toBe('main.tex');
  });
  test('falls back to nested tex files', () => {
    const tree: FileNode[] = [
      { name: 'src', path: 'src', kind: 'dir', children: [f('src/doc.tex')] },
    ];
    expect(guessMainFile(tree)).toBe('src/doc.tex');
  });
  test('returns null without tex files', () => {
    expect(guessMainFile([f('img.png')])).toBeNull();
  });
});

test('isTextFile', () => {
  expect(isTextFile('refs.bib')).toBe(true);
  expect(isTextFile('fig.png')).toBe(false);
});
