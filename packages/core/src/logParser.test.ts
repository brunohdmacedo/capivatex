import { describe, expect, test } from 'vitest';
import { isProjectFile, missingFileOf, parseLatexLog, summarizeLog } from './logParser';

describe('parseLatexLog', () => {
  test('extracts file-line-error entries', () => {
    const log = './main.tex:12: Undefined control sequence.\nl.12 \\foo\n';
    const [entry] = parseLatexLog(log);
    expect(entry).toMatchObject({
      severity: 'error',
      file: 'main.tex',
      line: 12,
      message: 'Undefined control sequence.',
    });
  });

  test('extracts classic "!" errors with l.N line and current file', () => {
    const log = [
      '(./main.tex (./chapters/intro.tex',
      '! Missing $ inserted.',
      '<inserted text>',
      '                $',
      'l.7 a_b',
    ].join('\n');
    const [entry] = parseLatexLog(log);
    expect(entry).toMatchObject({ severity: 'error', file: 'chapters/intro.tex', line: 7 });
    expect(entry.message).toBe('Missing $ inserted.');
  });

  test('pops the file stack when parentheses close', () => {
    const log = ['(./main.tex (./a.tex)', '! Oops.', 'l.3 x'].join('\n');
    expect(parseLatexLog(log)[0].file).toBe('main.tex');
  });

  test('extracts LaTeX and package warnings with input line, joining continuation lines', () => {
    const log = [
      '(./main.tex',
      "LaTeX Warning: Reference `fig:x' on page 1 undefined on input line 42.",
      "Package natbib Warning: Citation `knuth84' on page 1 undefined",
      '(natbib)                on input line 50.',
    ].join('\n');
    const entries = parseLatexLog(log);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ severity: 'warning', file: 'main.tex', line: 42 });
    expect(entries[1]).toMatchObject({ severity: 'warning', line: 50 });
    expect(entries[1].message).toContain('Package natbib');
  });

  test('extracts bad boxes as info', () => {
    const log = '(./main.tex\nOverfull \\hbox (12.3pt too wide) in paragraph at lines 20--22\n';
    expect(parseLatexLog(log)[0]).toMatchObject({ severity: 'info', line: 20, file: 'main.tex' });
  });

  test('extracts Tectonic-style errors', () => {
    const entries = parseLatexLog('error: main.tex:3: Undefined control sequence');
    expect(entries[0]).toMatchObject({ severity: 'error', file: 'main.tex', line: 3 });
  });

  test('unwraps lines broken at 79 chars', () => {
    const long = 'LaTeX Warning: ' + 'x'.repeat(64);
    expect(long).toHaveLength(79);
    const entries = parseLatexLog(`${long}\nyy on input line 9.`);
    expect(entries[0].line).toBe(9);
  });

  test('deduplicates identical entries and returns empty for clean logs', () => {
    const dup = './main.tex:1: Boom\n./main.tex:1: Boom\n';
    expect(parseLatexLog(dup)).toHaveLength(1);
    expect(parseLatexLog('This is pdfTeX\nOutput written on main.pdf (1 page).')).toEqual([]);
  });
});

describe('parseLatexLog with real-world logs', () => {
  test('tracks system files whose paths contain spaces (MiKTeX)', () => {
    const log = [
      '(./main.tex',
      '(C:\\Program Files\\MiKTeX\\tex/generic/babel\\babel.sty',
      'Package babel Warning: Old name on input line 4320.',
      ')',
      "LaTeX Warning: Reference `x' on page 1 undefined on input line 12.",
    ].join('\n');
    const [pkg, ref] = parseLatexLog(log);
    expect(pkg.file).toBe('C:/Program Files/MiKTeX/tex/generic/babel/babel.sty');
    expect(ref).toMatchObject({ file: 'main.tex', line: 12 });
  });

  test('tracks files opened without ./ prefix (Tectonic)', () => {
    const log = "(main.tex\nLaTeX Warning: Reference `x' on page 1 undefined on input line 7.";
    expect(parseLatexLog(log)[0]).toMatchObject({ file: 'main.tex', line: 7 });
  });

  test('merges the same error reported by the .log and by Tectonic stderr', () => {
    const log =
      './main.tex:3: Undefined control sequence.\nerror: main.tex:3: Undefined control sequence';
    expect(parseLatexLog(log)).toHaveLength(1);
  });

  test('parses file-line-errors with Windows drive paths', () => {
    const [e] = parseLatexLog(
      'C:/Program Files/MiKTeX/tex/latex/foo/foo.sty:12: Package foo Error: bad.',
    );
    expect(e).toMatchObject({
      severity: 'error',
      line: 12,
      file: 'C:/Program Files/MiKTeX/tex/latex/foo/foo.sty',
    });
  });

  test('recognizes LaTeX Font warnings', () => {
    const [e] = parseLatexLog(
      '(./main.tex\nLaTeX Font Warning: Font shape `T1/cmr/m/n' + "' undefined on input line 5.",
    );
    expect(e).toMatchObject({ severity: 'warning', line: 5 });
  });

  test('does not glue an error onto a 79-character line', () => {
    const full = 'x'.repeat(79);
    const entries = parseLatexLog(`${full}\n! Undefined control sequence.\nl.4 \\foo`);
    expect(entries[0]).toMatchObject({ severity: 'error', line: 4 });
  });

  test('ignores Tectonic wrapper noise', () => {
    const log =
      'error: main.tex:3: Undefined control sequence\nerror: something bad happened inside XeTeX; its output follows:';
    expect(parseLatexLog(log)).toHaveLength(1);
  });
});

describe('isProjectFile', () => {
  test('rejects absolute and system paths', () => {
    expect(isProjectFile('main.tex')).toBe(true);
    expect(isProjectFile(undefined)).toBe(true);
    expect(isProjectFile('C:/Program Files/x.sty')).toBe(false);
    expect(isProjectFile('/usr/share/texmf/x.sty')).toBe(false);
  });
});

describe('summarizeLog', () => {
  test('counts by severity', () => {
    const entries = parseLatexLog('./a.tex:1: E\n(./a.tex\nLaTeX Warning: W on input line 2.\n');
    expect(summarizeLog(entries)).toEqual({ error: 1, warning: 1, info: 0 });
  });

  test('finds the missing file of a "File not found" error', () => {
    const [e] = parseLatexLog("./main.tex:3: LaTeX Error: File `tikz-cd.sty' not found.");
    expect(missingFileOf(e)).toBe('tikz-cd.sty');
    expect(missingFileOf({ message: 'Undefined control sequence.', raw: '' })).toBeNull();
  });
});
