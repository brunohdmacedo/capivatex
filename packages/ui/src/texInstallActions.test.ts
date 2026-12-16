import { beforeEach, describe, expect, test } from 'vitest';
import {
  MemStore,
  MemoryKeyValue,
  StoreFs,
  type EngineInfo,
  type Platform,
  type TexInstaller,
} from 'capivatex-core';
import { createAppStore } from './store';

const storage = new MemoryKeyValue();

function fakeInstaller() {
  const state = { installed: false, fail: false };
  const installer: TexInstaller = {
    status: async () => ({ supported: true, installed: state.installed, sizeMb: 172 }),
    install: async (onProgress) => {
      onProgress?.({ stage: 'download', percent: 50 });
      if (state.fail) throw new Error('sem rede');
      state.installed = true;
    },
    remove: async () => {
      state.installed = false;
    },
  };
  return { state, installer };
}

function platform(installer?: TexInstaller): Platform {
  const lua = (available: boolean): EngineInfo => ({
    id: 'lualatex',
    label: 'LuaLaTeX',
    source: 'system',
    available,
  });
  let installed = false;
  return {
    kind: 'desktop',
    fs: new StoreFs(new MemStore()),
    texInstaller: installer && {
      ...installer,
      install: async (p) => {
        await installer.install(p);
        installed = true;
      },
    },
    compiler: {
      detectEngines: async () => [lua(installed)],
      compile: async () => ({ success: false, log: '', durationMs: 0 }),
    },
  };
}

beforeEach(() => {
  for (const [k] of [...storage.entries()]) storage.removeItem(k);
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

describe('instalação do TinyTeX', () => {
  test('sem instalador (web), nada acontece', async () => {
    const s = createAppStore(platform());
    await s.getState().texInstallRefresh();
    expect(s.getState().texInstallState.supported).toBe(false);
    expect(await s.getState().texInstall()).toBe(false);
  });

  test('instala e procura os motores de novo', async () => {
    const { installer } = fakeInstaller();
    const s = createAppStore(platform(installer));
    await s.getState().texInstallRefresh();
    expect(s.getState().texInstallState).toMatchObject({
      supported: true,
      installed: false,
      sizeMb: 172,
    });
    await s.getState().detectEngines();
    expect(s.getState().engines[0]?.available).toBe(false);

    expect(await s.getState().texInstall()).toBe(true);
    expect(s.getState().texInstallState).toMatchObject({
      installed: true,
      busy: false,
      progress: null,
    });
    expect(s.getState().engines[0]?.available).toBe(true);
  });

  test('falha de rede mostra o erro e libera o botão', async () => {
    const { state, installer } = fakeInstaller();
    state.fail = true;
    const s = createAppStore(platform(installer));
    await s.getState().texInstallRefresh();
    expect(await s.getState().texInstall()).toBe(false);
    expect(s.getState().lastError).toMatch(/sem rede/);
    expect(s.getState().texInstallState.busy).toBe(false);
  });
});
