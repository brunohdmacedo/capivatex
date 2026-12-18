import { describe, expect, test } from 'vitest';
import { docstrip } from './fetch-busytex.mjs';

describe('docstrip', () => {
  test('keeps code of the chosen option and drops comments and other options', () => {
    const dtx = [
      '% \\iffalse meta-comment',
      '%<*driver>',
      '\\documentclass{ltxdoc}',
      '%</driver>',
      '%<code>\\ProvidesLanguage{x}',
      '%<*code>',
      '\\def\\a{1}',
      '% comentário',
      '%</code>',
    ].join('\n');
    expect(docstrip(dtx, 'code')).toBe('\\ProvidesLanguage{x}\n\\def\\a{1}');
  });

  test('rejects unbalanced guards', () => {
    expect(() => docstrip('%<*code>\n%</other>', 'code')).toThrow(/desbalanceada/);
  });
});
