import { describe, expect, test } from 'vitest';
import { extractOutline } from './outline';
import { mathRanges } from './prose';

describe('extractOutline', () => {
  test('lists sections with level and line, cleaning formatting', () => {
    const text = [
      '\\documentclass{article}',
      '\\begin{document}',
      '\\section{Introdução}',
      'texto',
      '\\subsection*{Um \\textbf{ótimo} começo}',
      '\\subsubsection[curto]{Fundo}',
      '% \\section{Comentada}',
      '\\chapter{Capítulo \\emph{um}}',
    ].join('\n');
    expect(extractOutline(text).map((i) => [i.level, i.title, i.line])).toEqual([
      ['section', 'Introdução', 3],
      ['subsection', 'Um ótimo começo', 5],
      ['subsubsection', 'Fundo', 6],
      ['chapter', 'Capítulo um', 8],
    ]);
    expect(extractOutline(text)[0]!.depth).toBe(2);
  });

  test('handles nested braces and an empty title', () => {
    expect(extractOutline('\\section{A {B} C}')[0]!.title).toBe('A B C');
    expect(extractOutline('\\section{}')[0]!.title).toBe('(sem título)');
    expect(extractOutline('sem seções')).toEqual([]);
  });
});

describe('mathRanges', () => {
  test('finds inline and display math with their bodies', () => {
    const r = mathRanges('a $x^2$ b \\[ y=1 \\] c \\begin{equation}z\\end{equation} d $$w$$');
    expect(r.map((m) => [m.tex, m.display])).toEqual([
      ['x^2', false],
      ['y=1', true],
      ['z', true],
      ['w', true],
    ]);
  });

  test('ignores commented math and escaped dollars', () => {
    expect(mathRanges('% $x$\n custo de \\$5 e $y$').map((m) => m.tex)).toEqual(['y']);
  });

  test('wraps align-like environments so they render', () => {
    const [m] = mathRanges('\\begin{align}a&=b\\end{align}');
    expect(m!.tex).toBe('\\begin{aligned}a&=b\\end{aligned}');
  });
});
