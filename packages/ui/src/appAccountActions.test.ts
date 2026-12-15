import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { MemStore, MemoryKeyValue, StoreFs, type Platform } from 'capivatex-core';
import { startFakeAccounts } from '../../sync/src/testAccountServer';
import { sanitizeRemoteSettings } from './appAccountActions';
import { createAppStore } from './store';

let fake: Awaited<ReturnType<typeof startFakeAccounts>>;
const storage = new MemoryKeyValue();

const platform = (extra: Partial<Platform> = {}): Platform => ({
  kind: 'web',
  fs: new StoreFs(new MemStore()),
  compiler: {
    detectEngines: async () => [],
    compile: async () => ({ success: false, log: '', durationMs: 0 }),
  },
  config: { supabaseUrl: fake.url, supabaseAnonKey: fake.anonKey },
  ...extra,
});

/** Um "aparelho": armazenamento próprio (localStorage) + loja. */
const device = (extra: Partial<Platform> = {}) => {
  const kv = new MemoryKeyValue();
  Object.defineProperty(globalThis, 'localStorage', { value: kv, configurable: true });
  return createAppStore(platform(extra));
};

beforeAll(async () => {
  fake = await startFakeAccounts();
});
afterAll(() => fake.close());
beforeEach(() => {
  for (const [k] of [...storage.entries()]) storage.removeItem(k);
});

describe('conta CapivaTeX', () => {
  test('needs an unlocked vault before signing in', async () => {
    const s = device();
    expect(await s.getState().appSignIn('x@example.com', 'senha-forte-1')).toBe(false);
    expect(s.getState().lastError).toMatch(/cofre/i);
    expect(s.getState().app.user).toBeNull();
  });

  test('signs up, stores the session only inside the vault, and signs out', async () => {
    const s = device();
    await s.getState().vaultCreate('mestra-12345');
    expect(await s.getState().appSignUp('ana@example.com', 'senha-forte-1', 'Ana')).toBe(true);
    expect(s.getState().app.user).toMatchObject({ email: 'ana@example.com', name: 'Ana' });
    const raw = [...(globalThis.localStorage as unknown as MemoryKeyValue).entries()].join();
    expect(raw).not.toContain('acc-');
    expect(raw).not.toContain('ref-');
    await s.getState().appSignOut();
    expect(s.getState().app.user).toBeNull();
    expect(await s.getState().appSignIn('ana@example.com', 'errada-errada')).toBe(false);
    expect(s.getState().lastError).toMatch(/incorretos/);
  });

  test('settings follow the account across devices, without secrets', async () => {
    const a = device();
    await a.getState().vaultCreate('mestra-12345');
    a.getState().updateSettings({ githubClientId: 'client-nao-sincroniza' });
    await a
      .getState()
      .appSignIn('ana@example.com', 'senha-forte-1')
      .catch(() => undefined);
    a.getState().updateSettings({ theme: 'dark', fontSize: 18, viewMode: 'pdf', gitName: 'Ana' });
    await a.getState().appSyncNow();
    const sent = fake.requests.filter(
      (r) => r.path.startsWith('/rest/v1/user_settings') && r.method === 'POST',
    );
    const body = JSON.stringify(sent.at(-1)?.body);
    expect(body).not.toMatch(/ClientId|accountKey|token/i);

    const b = device();
    await b.getState().vaultCreate('outra-mestra-1');
    expect(await b.getState().appSignIn('ana@example.com', 'senha-forte-1')).toBe(true);
    expect(b.getState().settings).toMatchObject({ theme: 'dark', fontSize: 18, viewMode: 'pdf' });
    expect(b.getState().settings.githubClientId).toBe('');
  });

  test('a changed preference is pushed after a pause, not on every keystroke', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const s = device();
      await s.getState().vaultCreate('mestra-12345');
      await s.getState().appSignIn('ana@example.com', 'senha-forte-1');
      const before = fake.requests.filter(
        (r) => r.method === 'POST' && r.path.includes('user_settings'),
      ).length;
      s.getState().updateSettings({ fontSize: 20 });
      s.getState().updateSettings({ fontSize: 21 });
      s.getState().updateSettings({ fontSize: 22 });
      await vi.advanceTimersByTimeAsync(2000);
      await vi.waitFor(() => {
        const after = fake.requests.filter(
          (r) => r.method === 'POST' && r.path.includes('user_settings'),
        );
        expect(after.length).toBe(before + 1);
        expect((after.at(-1)?.body as { settings: { fontSize: number } }).settings.fontSize).toBe(
          22,
        );
      });
    } finally {
      vi.useRealTimers();
    }
  });

  test('social sign-in goes through the OAuth launcher with PKCE', async () => {
    const s = device({
      oauth: {
        prepare: async () => 'http://127.0.0.1:1/',
        authorize: async (url) => `?code=${fake.socialLogin('gabi@example.com', url)}`,
      },
    });
    await s.getState().vaultCreate('mestra-12345');
    expect(await s.getState().appSignInSocial('google')).toBe(true);
    expect(s.getState().app.user?.email).toBe('gabi@example.com');
  });

  test('locking the vault drops the session from memory; unlocking brings it back', async () => {
    const s = device();
    await s.getState().vaultCreate('mestra-12345');
    await s.getState().appSignIn('ana@example.com', 'senha-forte-1');
    s.getState().vaultLock();
    expect(s.getState().app.user).toBeNull();
    await s.getState().vaultUnlock('mestra-12345');
    expect(s.getState().app.user?.email).toBe('ana@example.com');
  });

  test('profile update and a missing server config are reported clearly', async () => {
    const s = device();
    await s.getState().vaultCreate('mestra-12345');
    await s.getState().appSignIn('ana@example.com', 'senha-forte-1');
    expect(await s.getState().appUpdateProfile({ name: 'Ana Maria' })).toBe(true);
    expect(s.getState().app.user?.name).toBe('Ana Maria');

    const none = device({ config: {} });
    expect(none.getState().appConfigured()).toBe(false);
    await none.getState().vaultCreate('mestra-12345');
    await none.getState().appSignIn('a@b.co', 'x');
    expect(none.getState().lastError).toMatch(/servidor de contas/);
  });
});

describe('sanitizeRemoteSettings (dado externo não confiável)', () => {
  const settings = () => createAppStore(platform()).getState().settings;
  test('keeps only known keys with the right type and range', () => {
    const out = sanitizeRemoteSettings(
      {
        theme: 'dark',
        fontSize: 18,
        locale: 'en',
        viewMode: 'code',
        gitName: 'Ana',
        evil: 'x',
        githubClientId: 'roubado',
        accountUrl: 'https://evil.example',
      },
      settings(),
    );
    expect(out).toEqual({
      theme: 'dark',
      fontSize: 18,
      locale: 'en',
      viewMode: 'code',
      gitName: 'Ana',
    });
  });
  test('drops wrong types, unknown enum values and absurd numbers', () => {
    expect(
      sanitizeRemoteSettings(
        {
          theme: 'neon',
          locale: 'fr',
          viewMode: 'x',
          fontSize: 9999,
          autoCompile: 'yes',
          gitEmail: 5,
        },
        settings(),
      ),
    ).toEqual({});
    expect(sanitizeRemoteSettings({ gitName: 'x'.repeat(1000) }, settings()).gitName).toHaveLength(
      200,
    );
  });
});
