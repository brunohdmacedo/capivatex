import { describe, expect, test } from 'vitest';
import type { FileNode } from 'capivatex-core';
import { summarizeTree } from './overview';

const file = (path: string): FileNode => ({ name: path.split('/').pop()!, path, kind: 'file' });
const dir = (path: string, children: FileNode[]): FileNode => ({
  name: path.split('/').pop()!,
  path,
  kind: 'dir',
  children,
});

describe('summarizeTree', () => {
  test('counts files, folders and tex sources, including nested ones', () => {
    const tree = [
      file('main.tex'),
      file('refs.bib'),
      dir('chapters', [
        file('chapters/a.tex'),
        dir('chapters/deep', [file('chapters/deep/b.tex')]),
      ]),
      dir('figs', [file('figs/x.png')]),
    ];
    expect(summarizeTree(tree)).toEqual({
      files: 5,
      dirs: 3,
      texFiles: 3,
      mainFile: 'main.tex',
      rootFiles: 2,
      folders: [
        { name: 'chapters', files: 2 },
        { name: 'figs', files: 1 },
      ],
    });
  });

  test('handles an empty project and picks the first root tex when there is no main.tex', () => {
    expect(summarizeTree([])).toMatchObject({ files: 0, mainFile: null, folders: [] });
    expect(summarizeTree([file('z.bib'), file('tese.tex')]).mainFile).toBe('tese.tex');
  });
});
