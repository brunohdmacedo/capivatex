import { describe, expect, test } from 'vitest';
import { searchProjects } from './search';

const PROJECTS = [
  { name: 'Tese de Doutorado' },
  { name: 'Artigo IEEE 2025' },
  { name: 'Currículo' },
];

describe('searchProjects', () => {
  test('empty query keeps all projects', () => {
    expect(searchProjects('', PROJECTS)).toEqual(PROJECTS);
  });
  test('matches ignoring accents and case, all words required', () => {
    expect(searchProjects('curriculo', PROJECTS).map((p) => p.name)).toEqual(['Currículo']);
    expect(searchProjects('ieee 2025', PROJECTS)).toHaveLength(1);
    expect(searchProjects('ieee tese', PROJECTS)).toEqual([]);
  });
});
