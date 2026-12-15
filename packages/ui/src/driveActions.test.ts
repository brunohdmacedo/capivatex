import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { StoreFs, MemStore, type Platform } from 'capivatex-core';
import { startFakeDrive } from '../../sync/src/testDriveServer';
import { createAppStore } from './store';

const memoryStorage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

describe('Drive via store (OAuth falso + servidor Drive de teste)', () => {
  let drive: Awaited<ReturnType<typeof startFakeDrive>>;
  beforeAll(async () => {
    drive = await startFakeDrive('ACCESS');
    Object.defineProperty(globalThis, 'localStorage', {
      value: memoryStorage(),
      configurable: true,
    });
  });
  afterAll(() => drive.close());

  test('connects with PKCE, links the project and syncs both ways', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('P', [{ path: 'main.tex', content: 'v1' }]);
    const seen: { tokenBody?: URLSearchParams } = {};
    const platform: Platform = {
      kind: 'web',
      fs,
      compiler: {
        detectEngines: async () => [],
        compile: async () => ({ success: false, log: '', durationMs: 0 }),
      },
      config: { googleClientId: 'cid' },
      oauth: {
        prepare: async () => 'http://app.example/',
        // O "usuário" autoriza: o Google devolve code + o mesmo state.
        authorize: async (url) => `?code=C0DE&state=${new URL(url).searchParams.get('state')}`,
      },
      httpFetch: async (url, init) => {
        if (url.startsWith('https://oauth2.googleapis.com/token')) {
          seen.tokenBody = new URLSearchParams(init?.body as string);
          return new Response(
            JSON.stringify({ access_token: 'ACCESS', refresh_token: 'R', expires_in: 3600 }),
          );
        }
        return fetch(
          url
            .replace('https://www.googleapis.com/upload/drive/v3', drive.endpoints.upload)
            .replace('https://www.googleapis.com/drive/v3', drive.endpoints.api),
          init,
        );
      },
    };
    const store = createAppStore(platform);
    const s = () => store.getState();
    expect(s().driveConfigured()).toBe(true);

    await s().openProject({ name: 'Meu', root: 'P' });
    expect(s().drive).toMatchObject({ connected: false, linked: false });

    // Sem cofre aberto o Drive não conecta (os tokens só existem cifrados).
    await s().driveConnect();
    expect(s().lastError).toMatch(/cofre/i);
    expect(s().drive.connected).toBe(false);
    s().clearError();
    expect(await s().vaultCreate('senha-de-teste')).toBe(true);

    await s().driveConnect();
    expect(s().lastError).toBeNull();
    expect(s().drive.connected).toBe(true);
    expect(seen.tokenBody?.get('code_verifier')).toBeTruthy();
    expect(seen.tokenBody?.get('code')).toBe('C0DE');

    await s().driveLink(true);
    expect(s().lastError).toBeNull();
    expect(s().drive.lastReport?.uploaded).toEqual(['main.tex']);
    expect(new TextDecoder().decode(drive.find('main.tex')!.data)).toBe('v1');

    // Alguém edita no Drive; o próximo "sincronizar agora" traz para o projeto aberto.
    drive.setContent(drive.find('main.tex')!.id, 'v2-nuvem');
    await s().driveSyncNow();
    expect(s().drive.lastReport?.downloaded).toEqual(['main.tex']);
    expect(await fs.readText('P', 'main.tex')).toBe('v2-nuvem');
    expect(s().docs['main.tex']?.content).toBe('v2-nuvem');

    // Reabrir o projeto lembra da ligação e do login.
    await s().closeProject();
    await s().openProject({ name: 'Meu', root: 'P' });
    expect(s().drive).toMatchObject({ connected: true, linked: true });
    await s().closeProject();

    await s().driveDisconnect();
    expect(s().drive.connected).toBe(false);
  });

  test('a denied authorization surfaces an error and stays disconnected', async () => {
    const fs = new StoreFs(new MemStore());
    const platform: Platform = {
      kind: 'web',
      fs,
      compiler: {
        detectEngines: async () => [],
        compile: async () => ({ success: false, log: '', durationMs: 0 }),
      },
      config: { googleClientId: 'cid' },
      oauth: {
        prepare: async () => 'http://x/',
        authorize: async () => '?error=access_denied&state=x',
      },
    };
    const store = createAppStore(platform);
    await store.getState().vaultUnlock('senha-de-teste');
    await store.getState().driveConnect();
    expect(store.getState().lastError).toMatch(/recusada/);
    expect(store.getState().drive.connected).toBe(false);
    expect(store.getState().drive.busy).toBeNull();
  });
});
