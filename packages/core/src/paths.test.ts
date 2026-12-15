import { zipSync, strToU8 } from 'fflate';
import { describe, expect, test } from 'vitest';
import { isSafeRelativePath, remapPath, validateFileName } from './paths';
import { unzipProject } from './zip';

describe('file names and paths', () => {
  test('rejects names that break on some operating system', () => {
    expect(validateFileName('capitulo 1.tex')).toBeNull();
    for (const bad of ['', '..', 'a/b', 'a\\b', 'a:b', 'nul', 'CON.tex', 'x.', 'x ', 'a*b']) {
      expect(validateFileName(bad), bad).not.toBeNull();
    }
  });

  test('accepts only normal relative paths', () => {
    expect(isSafeRelativePath('img/fig.png')).toBe(true);
    for (const bad of ['', '/etc/passwd', '../x', 'a/../b', 'C:/x', 'a\\b', 'a//b', './a']) {
      expect(isSafeRelativePath(bad), bad).toBe(false);
    }
  });

  test('remaps paths inside a moved folder only', () => {
    expect(remapPath('cap/intro.tex', 'cap', 'capitulos')).toBe('capitulos/intro.tex');
    expect(remapPath('capa.tex', 'cap', 'capitulos')).toBe('capa.tex');
    expect(remapPath('cap', 'cap', 'x/cap')).toBe('x/cap');
  });
});

describe('unzipProject', () => {
  test('strips a single top folder and drops macOS metadata', () => {
    const zip = zipSync({
      'proj/main.tex': strToU8('x'),
      'proj/img/a.png': new Uint8Array([1, 2]),
      '__MACOSX/proj/._main.tex': strToU8(''),
    });
    expect(
      unzipProject(zip)
        .map((e) => e.path)
        .sort(),
    ).toEqual(['img/a.png', 'main.tex']);
  });

  test('keeps a flat ZIP as is and drops unsafe paths', () => {
    const zip = zipSync({ 'main.tex': strToU8('x'), '../evil.tex': strToU8('x') });
    expect(unzipProject(zip).map((e) => e.path)).toEqual(['main.tex']);
  });

  test('drops .git and .capivatex so a foreign ZIP cannot plant a remote or internal files', () => {
    const zip = zipSync({
      'p/main.tex': strToU8('x'),
      'p/.git/config': strToU8('[remote "origin"] url = https://evil.example/x.git'),
      'p/.GIT/HEAD': strToU8('x'),
      'p/.capivatex/project': strToU8('x'),
    });
    expect(unzipProject(zip).map((e) => e.path)).toEqual(['main.tex']);
  });

  test('rejects garbage and empty archives', () => {
    expect(() => unzipProject(strToU8('not a zip'))).toThrow();
    expect(() => unzipProject(zipSync({ '../x': strToU8('1') }))).toThrow(/não contém/);
  });
});
