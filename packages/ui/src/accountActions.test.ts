import { beforeEach, describe, expect, test } from 'vitest';
import { MemStore, MemoryKeyValue, StoreFs, type Platform } from 'capivatex-core';
import { createAppStore } from './store';

const storage = new MemoryKeyValue();
const platform = (extra: Partial<Platform> = {}): Platform => ({
  kind: 'web',
  fs: new StoreFs(new MemStore()),
  compiler: {
    detectEngines: async () => [],
    compile: async () => ({ success: false, log: '', durationMs: 0 }),
  },
  ...extra,
});

beforeEach(() => {
  for (const [k] of [...storage.entries()]) storage.removeItem(k);
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

describe('contas e cofre', () => {
  test('starts without a vault; creating one unlocks it', async () => {
    const s = createAppStore(platform());
    expect(s.getState().vault).toMatchObject({ exists: false, unlocked: false });
    expect(await s.getState().vaultCreate('senha-segura-1')).toBe(true);
    expect(s.getState().vault).toMatchObject({ exists: true, unlocked: true });
  });

  test('saves tokens encrypted, shows labels, and hides them once locked', async () => {
    const s = createAppStore(platform());
    await s.getState().vaultCreate('senha-segura-1');
    await s.getState().accountSaveToken('github', 'ghp_SEGREDO', 'octocat');
    expect(s.getState().vault.accounts.github).toBe('octocat');
    expect([...storage.entries()].join()).not.toContain('ghp_SEGREDO');
    s.getState().vaultLock();
    expect(s.getState().vault.unlocked).toBe(false);
    expect(s.getState().vault.accounts.github).toBeNull();
    expect(s.getState().accountToken('github')).toBeUndefined();
  });

  test('wrong password keeps it locked and reports an error', async () => {
    const s = createAppStore(platform());
    await s.getState().vaultCreate('senha-segura-1');
    s.getState().vaultLock();
    expect(await s.getState().vaultUnlock('errada-errada')).toBe(false);
    expect(s.getState().lastError).toMatch(/senha/i);
    expect(s.getState().vault.unlocked).toBe(false);
    expect(await s.getState().vaultUnlock('senha-segura-1')).toBe(true);
  });

  test('git credentials come from the matching account only', async () => {
    const s = createAppStore(platform());
    await s.getState().vaultCreate('senha-segura-1');
    await s.getState().accountSaveToken('github', 'ghp_x');
    await s.getState().accountSaveToken('overleaf', 'olp_y');
    const creds = s.getState().accountGitCredentials;
    expect(creds('https://github.com/u/r.git')).toEqual({ username: undefined, token: 'ghp_x' });
    expect(creds('https://git.overleaf.com/abc')).toEqual({ username: 'git', token: 'olp_y' });
    // Nunca envia o token para outro host.
    expect(creds('https://evil.example/u/r.git')).toBeNull();
    expect(creds('https://github.com.evil.example/u/r')).toBeNull();
    expect(creds(null)).toBeNull();
    // Só HTTPS, na porta padrão.
    expect(creds('http://github.com/u/r.git')).toBeNull();
    expect(creds('https://github.com:8443/u/r.git')).toBeNull();
    s.getState().vaultLock();
    expect(creds('https://github.com/u/r.git')).toBeNull();
  });

  test('a corrupt legacy entry is still removed from plain storage', async () => {
    storage.setItem('capivatex.drive.tokens.v1', '{not json');
    const s = createAppStore(platform());
    await s.getState().vaultCreate('senha-segura-1');
    expect(storage.getItem('capivatex.drive.tokens.v1')).toBeNull();
  });

  test('disconnect removes only that account', async () => {
    const s = createAppStore(platform());
    await s.getState().vaultCreate('senha-segura-1');
    await s.getState().accountSaveToken('github', 'a');
    await s.getState().accountSaveToken('onedrive', 'b');
    await s.getState().accountDisconnect('github');
    expect(s.getState().vault.accounts).toMatchObject({ github: null, onedrive: 'conectado' });
  });

  test('migrates the old plain-text Drive tokens into the vault and deletes them', async () => {
    storage.setItem(
      'capivatex.drive.tokens.v1',
      JSON.stringify({ accessToken: 'OLD', refreshToken: 'R', expiresAt: 1 }),
    );
    const s = createAppStore(platform());
    await s.getState().vaultCreate('senha-segura-1');
    expect(storage.getItem('capivatex.drive.tokens.v1')).toBeNull();
    expect(s.getState().accountToken('drive')?.accessToken).toBe('OLD');
    expect(s.getState().drive.connected).toBe(true);
  });

  test('OAuth connect stores the token; a missing client id explains what to do', async () => {
    const seen: string[] = [];
    const s = createAppStore(
      platform({
        oauth: {
          prepare: async () => 'http://127.0.0.1:1/',
          authorize: async (url) => {
            seen.push(url);
            return `?code=C&state=${new URL(url).searchParams.get('state')}`;
          },
        },
        httpFetch: async () => new Response(JSON.stringify({ access_token: 'GHTOKEN' })),
      }),
    );
    await s.getState().vaultCreate('senha-segura-1');
    await s.getState().accountConnect('github');
    expect(s.getState().lastError).toMatch(/client ID/i);
    s.getState().clearError();
    s.getState().updateSettings({ githubClientId: 'Iv1.abc' });
    await s.getState().accountConnect('github');
    expect(s.getState().lastError).toBeNull();
    expect(seen[0]).toContain('github.com/login/oauth/authorize');
    expect(s.getState().accountToken('github')?.accessToken).toBe('GHTOKEN');
  });
});
