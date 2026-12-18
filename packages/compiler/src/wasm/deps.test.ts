import { describe, expect, test } from 'vitest';
import {
  chooseTier,
  extrasFor,
  missingFiles,
  requiredFiles,
  upgradeFor,
  type BusyTexIndex,
} from './deps';

const index: BusyTexIndex = {
  version: 'test',
  tiers: ['basic', 'recommended', 'extra'],
  sizes: {},
  files: {
    'article.cls': 0,
    'amsmath.sty': 0,
    'babel.sty': 0,
    'tikz.sty': 1,
    'beamer.cls': 1,
    'beamerthemeMadrid.sty': 1,
    'memoir.cls': 1,
    'biblatex.sty': 2,
    'moderncv.cls': 2,
    'tikz-cd.sty': 2,
    'plain.bst': 0,
  },
  extras: { abntex2: ['abntex2.cls', 'abntex2cite.sty', 'abntex2-alf.bst'] },
};

describe('requiredFiles', () => {
  test('collects classes, packages, themes and bibliography styles, ignoring comments', () => {
    const files = requiredFiles([
      String.raw`\documentclass[12pt]{article}
\usepackage[utf8]{inputenc}
\usepackage{amsmath, tikz}% \usepackage{commented}
% \usepackage{biblatex}
\usetheme{Madrid}
\bibliographystyle{plain}
\usetikzlibrary{arrows.meta, calc}`,
    ]);
    expect([...files].sort()).toEqual(
      [
        'amsmath.sty',
        'article.cls',
        'beamerthemeMadrid.sty',
        'inputenc.sty',
        'plain.bst',
        'tikz.sty',
        'tikzlibraryarrows.meta.code.tex',
        'tikzlibrarycalc.code.tex',
      ].sort(),
    );
  });

  test('babel languages, also given as class options, become .ldf files', () => {
    const files = requiredFiles([
      String.raw`\documentclass[12pt,english]{article}
\usepackage[main=brazilian, french]{babel}`,
    ]);
    expect(files.has('brazilian.ldf')).toBe(true);
    expect(files.has('french.ldf')).toBe(true);
    expect(files.has('english.ldf')).toBe(true);
  });

  test('an escaped percent sign is not a comment', () => {
    expect(requiredFiles([String.raw`50\% \usepackage{tikz}`]).has('tikz.sty')).toBe(true);
  });
});

describe('chooseTier', () => {
  test('picks the smallest set that has every package', () => {
    expect(chooseTier(['article.cls', 'amsmath.sty'], index, [])).toBe('basic');
    expect(chooseTier(['article.cls', 'tikz.sty'], index, [])).toBe('recommended');
    expect(chooseTier(['moderncv.cls', 'tikz.sty'], index, [])).toBe('extra');
  });

  test('ignores files shipped with the project and unknown names', () => {
    expect(chooseTier(['biblatex.sty', 'mine.sty'], index, ['sty/biblatex.sty'])).toBe('basic');
  });
});

describe('extrasFor', () => {
  test('includes a supplementary group when any of its files is required', () => {
    expect(extrasFor(['abntex2.cls', 'amsmath.sty'], index, [])).toEqual(['abntex2']);
    expect(extrasFor(['amsmath.sty'], index, [])).toEqual([]);
    expect(extrasFor(['abntex2.cls'], index, ['abntex2.cls'])).toEqual([]);
  });
});

describe('missing files and upgrades', () => {
  const log =
    String.raw`! LaTeX Error: File ` +
    '`tikz-cd.sty' +
    String.raw`' not found.
Type X to quit or <RETURN> to proceed,
I couldn't open style file plainnat.bst`;

  test('extracts missing file names from the log', () => {
    expect(missingFiles(log).sort()).toEqual(['plainnat.bst', 'tikz-cd.sty']);
  });

  test('upgrades only when a larger set has the file', () => {
    expect(upgradeFor(['tikz-cd.sty'], index, 'basic')).toBe('extra');
    expect(upgradeFor(['tikz.sty'], index, 'recommended')).toBeNull();
    expect(upgradeFor(['nowhere.sty'], index, 'basic')).toBeNull();
  });
});
