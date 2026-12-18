import { describe, expect, test } from 'vitest';
import {
  CATEGORIES,
  TEMPLATES,
  filesFor,
  getTemplate,
  normalizeText,
  searchTemplates,
} from './index';

describe('templates', () => {
  test('every template ships a main.tex and only safe relative paths', () => {
    expect(TEMPLATES.map((t) => t.id).sort()).toEqual(
      [
        'abnt',
        'acm',
        'acs',
        'elsevier',
        'ams',
        'article',
        'beamer',
        'cv',
        'exam',
        'ieee',
        'letter',
        'poster',
        'report',
        'thesis',
      ].sort(),
    );
    for (const t of TEMPLATES) {
      expect(
        t.files.map((f) => f.path),
        t.id,
      ).toContain('main.tex');
      for (const f of t.files) {
        expect(f.path).not.toMatch(/(^|\/)\.\.(\/|$)|^\/|\\/);
        expect(f.content.length, `${t.id}/${f.path}`).toBeGreaterThan(0);
      }
    }
  });

  test('a bibliography referenced by \\bibliography exists in the template', () => {
    for (const t of TEMPLATES) {
      const main = t.files.find((f) => f.path === 'main.tex')!.content;
      const bib = /\\bibliography\{([^}]+)\}/.exec(main)?.[1];
      if (bib)
        expect(
          t.files.map((f) => f.path),
          t.id,
        ).toContain(`${bib}.bib`);
    }
  });

  test('chapter files keep their folder', () => {
    expect(getTemplate('thesis').files.map((f) => f.path)).toContain('capitulos/introducao.tex');
    expect(
      filesFor('article', { '../files/article/a/b.tex': 'x', '../files/other/c.tex': 'y' }),
    ).toEqual([{ path: 'a/b.tex', content: 'x' }]);
  });
});

describe('categories and search', () => {
  test('every template belongs to a known category and has keywords', () => {
    const ids = CATEGORIES.map((c) => c.id);
    for (const t of TEMPLATES) {
      expect(ids, t.id).toContain(t.category);
      expect(t.keywords.length, t.id).toBeGreaterThan(0);
    }
  });

  test('normalizeText drops accents, case and punctuation', () => {
    expect(normalizeText('  Pôster A0! ')).toBe('poster a0');
  });

  test('empty query returns everything', () => {
    expect(searchTemplates('  ', 'pt-BR')).toHaveLength(TEMPLATES.length);
  });

  test('finds by keyword, accent-insensitive and in either language', () => {
    expect(searchTemplates('quimica', 'pt-BR').map((t) => t.id)).toContain('acs');
    expect(searchTemplates('Química', 'en').map((t) => t.id)).toContain('acs');
    expect(searchTemplates('USP', 'pt-BR').map((t) => t.id)).toEqual(['abnt']);
    expect(searchTemplates('revista', 'pt-BR').map((t) => t.id)).toEqual(
      expect.arrayContaining(['ieee', 'ams', 'acs']),
    );
  });

  test('all words must match', () => {
    expect(searchTemplates('ieee conferencia', 'pt-BR').map((t) => t.id)).toEqual(['ieee']);
    expect(searchTemplates('ieee tese', 'pt-BR')).toEqual([]);
  });
});
