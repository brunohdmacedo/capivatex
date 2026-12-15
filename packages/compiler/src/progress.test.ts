import { describe, expect, test } from 'vitest';
import { classifyOutputLine } from './progress';

describe('classifyOutputLine', () => {
  test('detects Tectonic package downloads', () => {
    expect(classifyOutputLine('note: downloading tikz.sty')).toEqual({
      kind: 'download',
      item: 'tikz.sty',
    });
  });
  test('detects latexmk stages', () => {
    expect(classifyOutputLine('Running \'biber  "main"\'')).toEqual({
      kind: 'stage',
      stage: 'biber',
    });
  });
  test('falls back to plain lines', () => {
    expect(classifyOutputLine('Output written on main.pdf')).toEqual({
      kind: 'line',
      text: 'Output written on main.pdf',
    });
  });
});
