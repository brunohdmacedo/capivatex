import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  forwardSearch,
  inputToProjectPath,
  inverseSearch,
  parseSynctex,
  parseSynctexGz,
} from './synctex';

const ROOT = 'C:/proj';
const fixture = parseSynctexGz(
  readFileSync(new URL('./__fixtures__/sample.synctex.gz', import.meta.url)),
);
const source = readFileSync(new URL('./__fixtures__/sample.tex', import.meta.url), 'utf8').split(
  '\n',
);
const lineOf = (needle: string) => source.findIndex((l) => l.includes(needle)) + 1;

describe('parseSynctex', () => {
  test('reads inputs, pages and converts sp to PDF points', () => {
    const st = parseSynctex(
      [
        'SyncTeX Version:1',
        'Input:1:./main.tex',
        'Input:2:',
        'Output:pdf',
        'Magnification:1000',
        'Unit:1',
        'X Offset:0',
        'Y Offset:0',
        'Content:',
        '{1',
        '(1,7:6578176,13156352:32890880,657817,0',
        'x1,8:0,0',
        '}1',
        'Postamble:',
      ].join('\n'),
    );
    expect(st.inputs.get(1)).toBe('./main.tex');
    expect(st.inputs.has(2)).toBe(false);
    expect(st.records).toHaveLength(2);
    const [box] = st.records;
    expect(box).toMatchObject({ kind: 'hbox', page: 1, tag: 1, line: 7 });
    expect(box.x).toBeCloseTo(100);
    expect(box.y).toBeCloseTo(200);
    expect(box.width).toBeCloseTo(500);
    expect(box.height).toBeCloseTo(10);
  });

  test('real pdfLaTeX output has records on page 1 for the main file', () => {
    expect(fixture.inputs.get(1)).toBe('./main.tex');
    expect(fixture.records.some((r) => r.page === 1 && r.tag === 1)).toBe(true);
  });
});

describe('inputToProjectPath', () => {
  test('maps relative and absolute-in-root paths, rejects external files', () => {
    expect(inputToProjectPath('./chapters/intro.tex', ROOT)).toBe('chapters/intro.tex');
    expect(inputToProjectPath('C:\\proj\\chapters\\a.tex', ROOT)).toBe('chapters/a.tex');
    expect(inputToProjectPath('c:/PROJ/main.tex', 'C:\\proj\\')).toBe('main.tex');
    expect(inputToProjectPath('C:/texmf/tex/latex/base/article.cls', ROOT)).toBeNull();
    expect(inputToProjectPath('/usr/share/texmf/x.sty', '/home/u/p')).toBeNull();
  });
});

describe('forward and inverse search on a real document', () => {
  test('a section heading maps to a sensible rectangle on page 1', () => {
    const [rect] = forwardSearch(fixture, ROOT, 'main.tex', lineOf('\\section{Tabela}'));
    expect(rect.page).toBe(1);
    // A4 = 595 × 842 pt; o título da seção fica dentro da área de texto.
    expect(rect.x).toBeGreaterThan(50);
    expect(rect.x + rect.width).toBeLessThan(560);
    expect(rect.y).toBeGreaterThan(100);
    expect(rect.y).toBeLessThan(800);
  });

  test('a body text line is highlighted across the visual line, not just the indent', () => {
    const rects = forwardSearch(fixture, ROOT, 'main.tex', lineOf('A velocidade da luz'));
    expect(rects.length).toBeGreaterThan(0);
    expect(Math.max(...rects.map((r) => r.width))).toBeGreaterThan(150);
    expect(rects.every((r) => r.height > 4 && r.height < 30)).toBe(true);
  });

  test('later lines appear lower on the page (or on later pages)', () => {
    const a = forwardSearch(fixture, ROOT, 'main.tex', lineOf('\\section{Introdu'))[0];
    const b = forwardSearch(fixture, ROOT, 'main.tex', lineOf('\\section{Tabela}'))[0];
    expect(a.page < b.page || (a.page === b.page && a.y < b.y)).toBe(true);
  });

  test('round trip: code → PDF → code returns the same line', () => {
    const lines = [
      '\\section{Introdu',
      '\\section{Tabela}',
      '\\section{Figura',
      'A velocidade da luz',
    ].map(lineOf);
    for (const line of lines) {
      const [rect] = forwardSearch(fixture, ROOT, 'main.tex', line);
      const hit = inverseSearch(
        fixture,
        ROOT,
        rect.page,
        rect.x + rect.width / 2,
        rect.y + rect.height / 2,
      );
      expect(hit, `line ${line}`).toEqual({ file: 'main.tex', line });
    }
  });

  test('blank source lines snap to the next line with output', () => {
    const blank = source.findIndex((l, i) => i > lineOf('\\maketitle') && l.trim() === '') + 1;
    expect(forwardSearch(fixture, ROOT, 'main.tex', blank).length).toBeGreaterThan(0);
  });

  test('unknown files and empty areas are handled', () => {
    expect(forwardSearch(fixture, ROOT, 'missing.tex', 3)).toEqual([]);
    expect(inverseSearch(fixture, ROOT, 99, 10, 10)).toBeNull();
  });
});
