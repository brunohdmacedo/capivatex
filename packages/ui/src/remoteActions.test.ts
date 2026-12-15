import { beforeEach, describe, expect, test } from 'vitest';
import { MemStore, MemoryKeyValue, StoreFs, StoreRawFs, type Platform } from 'capivatex-core';
import { createAppStore } from './store';

const storage = new MemoryKeyValue();
const ID = '5f1c2b3a4d5e6f7a8b9c0d1e';

const platform = (httpFetch?: Platform['httpFetch']): Platform => {
  const store = new MemStore();
  return {
    kind: 'web',
    fs: new StoreFs(store),
    raw: new StoreRawFs(store),
    httpFetch,
    compiler: {
      detectEngines: async () => [],
      compile: async () => ({ success: false, log: '', durationMs: 0 }),
    },
  };
};

const repo = (n: string, priv: boolean) => ({
  full_name: `eu/${n}`,
  name: n,
  description: '',
  private: priv,
  clone_url: `https://github.com/eu/${n}.git`,
  updated_at: '2026-01-01T00:00:00Z',
});

beforeEach(() => {
  for (const [k] of [...storage.entries()]) storage.removeItem(k);
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

describe('repositórios remotos', () => {
  test('GitHub list needs the account; with it, private repos show up', async () => {
    let auth = '';
    const s = createAppStore(
      platform(async (_url, init) => {
        auth = (init?.headers as Record<string, string>).Authorization ?? '';
        return new Response(JSON.stringify([repo('segredo', true), repo('aberto', false)]));
      }),
    );
    await s.getState().remoteLoadGithub();
    expect(s.getState().remote.github.status).toBe('error');
    expect(s.getState().remote.github.error).toMatch(/Conecte/);

    await s.getState().vaultCreate('senha-segura-1');
    await s.getState().accountSaveToken('github', 'ghp_TOKEN', 'eu');
    await s.getState().remoteLoadGithub();
    const github = s.getState().remote.github;
    expect(github.status).toBe('ready');
    expect(github.repos.map((r) => [r.name, r.private])).toEqual([
      ['segredo', true],
      ['aberto', false],
    ]);
    expect(auth).toBe('Bearer ghp_TOKEN');
  });

  test('a GitHub failure becomes a readable error, not a crash', async () => {
    const s = createAppStore(platform(async () => new Response('{}', { status: 401 })));
    await s.getState().vaultCreate('senha-segura-1');
    await s.getState().accountSaveToken('github', 'ruim');
    await s.getState().remoteLoadGithub();
    expect(s.getState().remote.github).toMatchObject({ status: 'error' });
    expect(s.getState().remote.github.error).toMatch(/recusou o token/);
  });

  test('Overleaf list: add by link, persist, dedupe, reject junk, remove', () => {
    const s = createAppStore(platform());
    const a = s.getState();
    expect(a.remoteAddOverleaf('lixo', 'x')).toBe(false);
    expect(a.remoteAddOverleaf(`https://www.overleaf.com/project/${ID}`, 'Minha tese')).toBe(true);
    expect(s.getState().remoteAddOverleaf(ID, 'Renomeada')).toBe(true);
    expect(s.getState().remote.overleaf).toEqual([{ id: ID, name: 'Renomeada' }]);

    // Outra sessão (novo store) lê o que ficou guardado.
    const again = createAppStore(platform());
    again.getState().remoteLoadOverleaf();
    expect(again.getState().remote.overleaf).toEqual([{ id: ID, name: 'Renomeada' }]);
    again.getState().remoteRemoveOverleaf(ID);
    expect(again.getState().remote.overleaf).toEqual([]);
  });

  test('clone is refused with a clear message and creates no project', async () => {
    const s = createAppStore(platform());
    await s.getState().loadProjects();
    // Sem conta.
    expect(await s.getState().remoteClone(`https://git.overleaf.com/${ID}`, 'T')).toBe(false);
    expect(s.getState().lastError).toMatch(/Conecte/);
    // Com conta, mas no navegador sem proxy CORS.
    await s.getState().vaultCreate('senha-segura-1');
    await s.getState().accountSaveToken('overleaf', 'olp_x');
    expect(await s.getState().remoteClone(`https://git.overleaf.com/${ID}`, 'T')).toBe(false);
    expect(s.getState().lastError).toMatch(/proxy CORS/);
    expect(s.getState().projects).toEqual([]);
    expect(s.getState().remote.cloning).toBeNull();
  });
});
