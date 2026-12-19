import { CompletionContext } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import type { ProjectIndex } from 'capivatex-core';
import { commandSource, isInMath, openEnvironment, projectSource } from './completions';

const index: ProjectIndex = {
  labels: [{ name: 'eq:einstein', file: 'main.tex' }],
  cites: [
    {
      key: 'knuth84',
      type: 'book',
      title: 'The TeXbook',
      author: 'Knuth',
      year: '1984',
      file: 'r.bib',
    },
  ],
  texFiles: ['cap/um'],
  images: ['img/a.png'],
  bibFiles: ['r.bib'],
  commands: ['R'],
  environments: ['meuteo'],
  urls: [{ url: 'https://doi.org/10.1/x', detail: 'Um artigo' }],
  brumareCited: ['fig-dos', 'fig-bandas'],
  brumareFiles: ['fig-dos.png'],
};

function run(source: ReturnType<typeof projectSource>, doc: string) {
  const state = EditorState.create({ doc });
  return source(new CompletionContext(state, doc.length, true));
}

describe('completions', () => {
  it('sugere chaves do .bib em \\cite, inclusive depois da vírgula', async () => {
    const r = await run(
      projectSource(() => index),
      'texto \\citep{a, kn',
    );
    expect(r && 'options' in r && r.options.map((o) => o.label)).toEqual(['knuth84']);
    expect(r && 'from' in r && r.from).toBe('texto \\citep{a, '.length);
  });

  it('sugere rótulos em \\ref e \\eqref', async () => {
    for (const cmd of ['\\ref{', '\\eqref{e']) {
      const r = await run(
        projectSource(() => index),
        cmd,
      );
      expect(r && 'options' in r && r.options[0]?.label).toBe('eq:einstein');
    }
  });

  it('sugere imagens, arquivos .tex e pacotes', async () => {
    const g = await run(
      projectSource(() => index),
      '\\includegraphics[width=3cm]{',
    );
    expect(g && 'options' in g && g.options[0]?.label).toBe('img/a.png');
    const i = await run(
      projectSource(() => index),
      '\\input{c',
    );
    expect(i && 'options' in i && i.options[0]?.label).toBe('cap/um');
    const p = await run(
      projectSource(() => index),
      '\\usepackage[utf8]{ama',
    );
    expect(p && 'options' in p && p.options.some((o) => o.label === 'amsmath')).toBe(true);
  });

  it('não sugere nada fora desses comandos', async () => {
    expect(
      await run(
        projectSource(() => index),
        'olá mundo',
      ),
    ).toBeNull();
  });

  it('detecta fórmulas', () => {
    expect(isInMath('antes $x + ')).toBe(true);
    expect(isInMath('antes $x$ depois ')).toBe(false);
    expect(isInMath('\\begin{equation}\n a = ')).toBe(true);
    expect(isInMath('\\begin{equation}\n a\n\\end{equation}\n texto ')).toBe(false);
    expect(isInMath('\\[ a + ')).toBe(true);
    expect(isInMath('custa \\$5 ')).toBe(false);
  });

  it('comandos matemáticos só aparecem em fórmulas; estruturas sempre', async () => {
    const inMath = await run(
      commandSource(() => index),
      '$a = \\fr',
    );
    const outside = await run(
      commandSource(() => index),
      'texto \\fr',
    );
    const labels = (r: Awaited<ReturnType<typeof run>>) =>
      r && 'options' in r ? r.options.map((o) => o.label) : [];
    expect(labels(inMath)).toContain('\\frac');
    expect(labels(outside)).not.toContain('\\frac');
    expect(labels(outside)).toContain('\\begin{figure}');
    expect(labels(outside)).toContain('\\R');
  });

  it('sugere prefixos em \\label{', async () => {
    const r = await run(
      projectSource(() => index),
      '\\label{f',
    );
    const labels = r && 'options' in r ? r.options.map((o) => o.label) : [];
    expect(labels).toContain('fig:');
    expect(labels).toContain('eq:');
  });

  it('sugere endereços em \\href e \\url', async () => {
    for (const cmd of ['\\href{', '\\url{']) {
      const r = await run(
        projectSource(() => index),
        `${cmd}https`,
      );
      expect(r && 'options' in r && r.options.map((o) => o.label)).toEqual([
        'https://doi.org/10.1/x',
      ]);
    }
  });

  it('sugere ambientes, os do projeto e o aberto em \\end{', async () => {
    const begin = await run(
      projectSource(() => index),
      '\\begin{me',
    );
    expect(begin && 'options' in begin && begin.options.map((o) => o.label)).toContain('meuteo');
    const end = await run(
      projectSource(() => index),
      '\\begin{itemize}\n\\item a\n\\end{',
    );
    const top =
      end && 'options' in end
        ? [...end.options].sort((a, b) => (b.boost ?? 0) - (a.boost ?? 0))[0]
        : null;
    expect(top?.label).toBe('itemize');
  });

  it('\\eqref prioriza equações', async () => {
    const r = await run(
      projectSource(() => ({
        ...index,
        labels: [
          { name: 'fig:a', file: 'm' },
          { name: 'eq:b', file: 'm' },
        ],
      })),
      '\\eqref{',
    );
    const opts =
      r && 'options' in r ? [...r.options].sort((a, b) => (b.boost ?? 0) - (a.boost ?? 0)) : [];
    expect(opts[0]?.label).toBe('eq:b');
  });

  it('openEnvironment ignora ambientes já fechados', () => {
    expect(openEnvironment('\\begin{a}\\begin{b}x\\end{b}')).toBe('a');
    expect(openEnvironment('\\begin{a}\\end{a}')).toBeNull();
  });

  it('comandos de texto aparecem fora de fórmulas e não dentro', async () => {
    const out = await run(
      commandSource(() => index),
      'texto \\text',
    );
    expect(out && 'options' in out && out.options.map((o) => o.label)).toContain('\\textbf');
    const inMath = await run(
      commandSource(() => index),
      '$x = \\text',
    );
    expect(inMath && 'options' in inMath && inMath.options.map((o) => o.label)).not.toContain(
      '\\textbf',
    );
  });

  it('sugere os nomes citados e os já enviados em \\brumare{', async () => {
    const r = await run(
      projectSource(() => index),
      '\\brumare{fig',
    );
    const opts = r && 'options' in r ? r.options : [];
    expect(opts.map((o) => o.label).sort()).toEqual(['fig-bandas', 'fig-dos']);
    expect(opts.find((o) => o.label === 'fig-dos')?.detail).toMatch(/enviada/);
    expect(opts.find((o) => o.label === 'fig-bandas')?.detail).toMatch(/aguardando/);
  });

  it('\\brumare aparece nos comandos de texto', async () => {
    const out = await run(
      commandSource(() => index),
      'texto \\brum',
    );
    expect(out && 'options' in out && out.options.map((o) => o.label)).toContain('\\brumare');
  });
});
