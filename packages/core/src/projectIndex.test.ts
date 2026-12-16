import { describe, expect, it } from 'vitest';
import { buildProjectIndex, parseBib } from './projectIndex';
import type { FileNode } from './types';

const tree: FileNode[] = [
  { name: 'main.tex', path: 'main.tex', kind: 'file' },
  { name: 'refs.bib', path: 'refs.bib', kind: 'file' },
  {
    name: 'img',
    path: 'img',
    kind: 'dir',
    children: [{ name: 'a.png', path: 'img/a.png', kind: 'file' }],
  },
  {
    name: 'cap',
    path: 'cap',
    kind: 'dir',
    children: [{ name: 'um.tex', path: 'cap/um.tex', kind: 'file' }],
  },
];

describe('projectIndex', () => {
  it('lê chaves, títulos e autores de um .bib', () => {
    const bib = `@article{knuth84, author = {Donald Knuth}, title = {The {TeX}book}, year = 1984}
@book{lamport94, title="LaTeX", year={1994}}
@comment{ignorado}`;
    const cites = parseBib(bib, 'refs.bib');
    expect(cites.map((c) => c.key)).toEqual(['knuth84', 'lamport94']);
    expect(cites[0]).toMatchObject({ author: 'Donald Knuth', year: '1984', type: 'article' });
    expect(cites[0]?.title).toBe('The {TeX}book');
    expect(cites[1]?.title).toBe('LaTeX');
  });

  it('coleta rótulos, comandos próprios e arquivos, ignorando comentários', () => {
    const index = buildProjectIndex(
      [
        {
          path: 'main.tex',
          content:
            '\\newcommand{\\R}{\\mathbb{R}}\n\\label{eq:um}\n% \\label{comentado}\n\\DeclareMathOperator{\\sen}{sen}',
        },
        { path: 'refs.bib', content: '@misc{k, title={T}}' },
      ],
      tree,
    );
    expect(index.labels.map((l) => l.name)).toEqual(['eq:um']);
    expect(index.commands).toEqual(['R', 'sen']);
    expect(index.cites.map((c) => c.key)).toEqual(['k']);
    expect(index.texFiles).toEqual(['main', 'cap/um']);
    expect(index.images).toEqual(['img/a.png']);
    expect(index.bibFiles).toEqual(['refs.bib']);
  });
});
