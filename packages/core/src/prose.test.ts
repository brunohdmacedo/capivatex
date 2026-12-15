import { describe, expect, test } from 'vitest';
import { nonProseRanges } from './prose';

/** Texto que sobra depois de remover os trechos que não são prosa. */
const prose = (text: string): string => {
  let out = '';
  let at = 0;
  for (const [from, to] of nonProseRanges(text)) {
    out += text.slice(at, from);
    at = to;
  }
  return (out + text.slice(at)).replace(/\s+/g, ' ').trim();
};

describe('nonProseRanges', () => {
  test('removes commands but keeps their text arguments', () => {
    expect(prose('Um \\textbf{texto importante} aqui')).toBe('Um {texto importante} aqui');
    expect(prose('\\section{Introdução}')).toBe('{Introdução}');
  });

  test('removes technical arguments entirely', () => {
    expect(prose('Veja \\cite[p. 3]{silva2020} e \\ref{fig:um}.')).toBe('Veja e .');
    expect(prose('\\usepackage[utf8]{inputenc}\n\\includegraphics[width=3cm]{foto}')).toBe('');
    expect(prose('\\begin{itemize}\n\\item Texto\n\\end{itemize}')).toBe('Texto');
  });

  test('removes inline and display math', () => {
    expect(prose('Seja $x^2 + y$ um valor')).toBe('Seja um valor');
    expect(prose('Antes $$a=b$$ depois')).toBe('Antes depois');
    expect(prose('A \\[ \\alpha \\] e \\(\\beta\\) fim')).toBe('A e fim');
    expect(prose('\\begin{equation*}\nE=mc^2\n\\end{equation*} Fim')).toBe('Fim');
    expect(prose('\\begin{align}\na &= b \\\\\nc &= d\n\\end{align}')).toBe('');
  });

  test('removes comments but not an escaped percent sign', () => {
    expect(prose('Texto % um comentário errrado\nmais')).toBe('Texto mais');
    expect(prose('100\\% certo')).toBe('100 certo');
  });

  test('removes urls and escaped symbols', () => {
    expect(prose('Em https://exemplo.com/xyz há \\& mais')).toBe('Em há mais');
  });

  test('ranges are sorted, disjoint and inside the text', () => {
    const text = '\\textbf{a} $b$ % c\n\\cite{d} \\emph{e}';
    const ranges = nonProseRanges(text);
    for (let i = 0; i < ranges.length; i++) {
      expect(ranges[i]![0]).toBeLessThan(ranges[i]![1]);
      expect(ranges[i]![1]).toBeLessThanOrEqual(text.length);
      if (i > 0) expect(ranges[i]![0]).toBeGreaterThan(ranges[i - 1]![1]);
    }
  });

  test('is linear enough for a large document', () => {
    const big = '\\section{Título} Texto com $x$ e \\cite{a}. % nota\n'.repeat(5000);
    const start = Date.now();
    nonProseRanges(big);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
