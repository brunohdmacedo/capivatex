import { describe, expect, test } from 'vitest';
import {
  listGithubRepos,
  overleafGitUrl,
  parseOverleafProject,
  sanitizeGithubRepos,
  sanitizeOverleafList,
  uniqueProjectName,
} from './remoteRepos';

const ID = '5f1c2b3a4d5e6f7a8b9c0d1e';
const repo = (n: string, priv = false) => ({
  full_name: `eu/${n}`,
  name: n,
  description: null,
  private: priv,
  clone_url: `https://github.com/eu/${n}.git`,
  updated_at: '2026-01-02T00:00:00Z',
});

function fakeFetch(pages: unknown[][], status = 200) {
  const calls: Array<{ url: string; auth: string | undefined }> = [];
  const fn = async (url: string, init?: RequestInit) => {
    calls.push({ url, auth: (init?.headers as Record<string, string>)?.Authorization });
    const page = Number(new URL(url).searchParams.get('page'));
    return new Response(JSON.stringify(pages[page - 1] ?? []), {
      status,
      headers: page < pages.length ? { link: '<x>; rel="next"' } : {},
    });
  };
  return { fn, calls };
}

describe('GitHub', () => {
  test('lists private repos too, across pages, sending the token as Bearer', async () => {
    const { fn, calls } = fakeFetch([[repo('a', true)], [repo('b')]]);
    const repos = await listGithubRepos('tok', fn);
    expect(repos.map((r) => [r.fullName, r.private])).toEqual([
      ['eu/a', true],
      ['eu/b', false],
    ]);
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.auth === 'Bearer tok')).toBe(true);
    expect(calls[0]!.url).toContain('affiliation=owner,collaborator,organization_member');
  });

  test('maps auth failures to readable errors', async () => {
    await expect(listGithubRepos('x', fakeFetch([[]], 401).fn)).rejects.toThrow(/recusou o token/);
    await expect(listGithubRepos('x', fakeFetch([[]], 403).fn)).rejects.toThrow(/negou/);
    await expect(listGithubRepos('x', fakeFetch([[]], 500).fn)).rejects.toThrow(/HTTP 500/);
  });

  test('drops malformed entries and clone URLs that are not on github.com', () => {
    const bad = [
      null,
      5,
      { full_name: 'a/b' },
      { ...repo('ok') },
      { ...repo('evil'), clone_url: 'https://evil.example/eu/evil.git' },
      { ...repo('http'), clone_url: 'http://github.com/eu/http.git' },
      { ...repo('cred'), clone_url: 'https://u:p@github.com/eu/cred.git' },
    ];
    expect(sanitizeGithubRepos(bad).map((r) => r.name)).toEqual(['ok']);
    expect(sanitizeGithubRepos({ not: 'a list' })).toEqual([]);
  });
});

describe('Overleaf', () => {
  test('parses ids from project links, git links or the bare id', () => {
    expect(parseOverleafProject(ID)).toBe(ID);
    expect(parseOverleafProject(`https://www.overleaf.com/project/${ID}`)).toBe(ID);
    expect(parseOverleafProject(`https://git.overleaf.com/${ID}`)).toBe(ID);
    expect(parseOverleafProject(`https://git.overleaf.com/${ID}.git`)).toBe(ID);
    expect(parseOverleafProject(`https://overleaf.example.org/project/${ID}`)).toBeNull();
    expect(parseOverleafProject(`http://www.overleaf.com/project/${ID}`)).toBeNull();
    expect(parseOverleafProject(`https://u:p@git.overleaf.com/${ID}`)).toBeNull();
    expect(parseOverleafProject('lixo')).toBeNull();
    expect(parseOverleafProject(`${ID}zz`)).toBeNull();
  });

  test('builds the git URL only for valid ids', () => {
    expect(overleafGitUrl(ID.toUpperCase())).toBe(`https://git.overleaf.com/${ID}`);
    expect(() => overleafGitUrl('../x')).toThrow(/inválido/);
  });

  test('stored list is sanitised, deduplicated and capped', () => {
    const list = sanitizeOverleafList([
      { id: ID, name: '  Tese  ' },
      { id: ID.toUpperCase(), name: 'duplicado' },
      { id: 'x', name: 'ruim' },
      { id: '6f1c2b3a4d5e6f7a8b9c0d1e' },
      'lixo',
    ]);
    expect(list).toEqual([
      { id: ID, name: 'Tese' },
      { id: '6f1c2b3a4d5e6f7a8b9c0d1e', name: '6f1c2b3a4d5e6f7a8b9c0d1e' },
    ]);
    expect(sanitizeOverleafList('x')).toEqual([]);
  });
});

describe('uniqueProjectName', () => {
  test('cleans the name and avoids existing ones', () => {
    expect(uniqueProjectName('eu/minha-tese', [])).toBe('eu minha-tese');
    expect(uniqueProjectName('Tese', ['tese', 'Tese 2'])).toBe('Tese 3');
    expect(uniqueProjectName('///', [])).toBe('Projeto remoto');
  });
});
