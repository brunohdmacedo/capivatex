import { beforeEach, describe, expect, test } from 'vitest';
import { MemStore, MemoryKeyValue, StoreFs, StoreRawFs, type Platform } from 'capivatex-core';
import { GitRepo, httpClient } from 'capivatex-sync';
import { createAppStore } from './store';

const storage = new MemoryKeyValue();

function setup() {
  const store = new MemStore();
  const raw = new StoreRawFs(store);
  const platform: Platform = {
    kind: 'web',
    fs: new StoreFs(store),
    raw,
    compiler: {
      detectEngines: async () => [],
      compile: async () => ({ success: false, log: '', durationMs: 0 }),
    },
  };
  return { platform, raw };
}

beforeEach(() => {
  for (const [k] of [...storage.entries()]) storage.removeItem(k);
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

describe('sincronização contínua com o Overleaf', () => {
  test('sem projeto aberto, não faz nada', async () => {
    const { platform } = setup();
    const s = createAppStore(platform);
    expect(await s.getState().overleafSyncNow()).toBe(false);
    expect(s.getState().overleafLive.status).toBe('off');
  });

  test('projeto que não é do Overleaf fica de fora', async () => {
    const { platform, raw } = setup();
    const s = createAppStore(platform);
    const project = await platform.fs.createProject('Meu', []);
    const repo = new GitRepo({ raw, http: httpClient(async () => new Response('')) }, project.root);
    await repo.init();
    await repo.setRemoteUrl('https://github.com/eu/repo.git');
    await s.getState().openProject(project);
    expect(await s.getState().overleafSyncNow()).toBe(false);
    expect(s.getState().overleafLive.status).toBe('off');
  });

  test('projeto do Overleaf sem conta desbloqueada mostra o motivo', async () => {
    const { platform, raw } = setup();
    // No app desktop o Git não precisa de proxy CORS.
    const s = createAppStore({ ...platform, kind: 'desktop' });
    const project = await platform.fs.createProject('Tese', []);
    const repo = new GitRepo({ raw, http: httpClient(async () => new Response('')) }, project.root);
    await repo.init();
    await repo.setRemoteUrl('https://git.overleaf.com/5f1c2b3a4d5e6f7a8b9c0d1e');
    await s.getState().openProject(project);
    expect(await s.getState().overleafSyncNow()).toBe(true);
    expect(s.getState().overleafLive.status).toBe('error');
    expect(s.getState().overleafLive.message).toMatch(/Overleaf/);
  });
});
