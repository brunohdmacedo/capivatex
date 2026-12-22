import { describe, expect, test } from 'vitest';
import { MemoryFs, type Platform } from 'capivatex-core';
import { createAppStore } from './store';

const make = (extra: Partial<Platform>) => {
  const opened: string[] = [];
  const platform: Platform = {
    kind: 'desktop',
    fs: new MemoryFs(),
    compiler: {
      detectEngines: async () => [],
      compile: async () => ({ success: false, log: '', durationMs: 0 }),
    },
    openExternal: async (url) => {
      opened.push(url);
    },
    ...extra,
  };
  return { store: createAppStore(platform), opened };
};

describe('menu do site e BrUMaRe', () => {
  test('abre o BrUMaRe instalado e não abre o site', async () => {
    const { store, opened } = make({ openBrumare: async () => true });
    await store.getState().openBrumare();
    expect(opened).toEqual([]);
  });

  test('sem BrUMaRe instalado (ou se falhar), abre o site do BrUMaRe', async () => {
    const a = make({ openBrumare: async () => false });
    await a.store.getState().openBrumare();
    expect(a.opened).toEqual(['https://brunohdmacedo.tech/brumare/']);
    const b = make({
      openBrumare: async () => {
        throw new Error('x');
      },
    });
    await b.store.getState().openBrumare();
    expect(b.opened).toEqual(['https://brunohdmacedo.tech/brumare/']);
  });

  test('na web (sem openBrumare) vai direto ao site', async () => {
    const { store, opened } = make({ kind: 'web' });
    await store.getState().openBrumare();
    expect(opened).toEqual(['https://brunohdmacedo.tech/brumare/']);
  });

  test('só o aplicativo de computador expõe o instalador de atualizações', () => {
    expect(make({}).store.getState().installer).toBeUndefined();
    const installer = {
      version: async () => '1.0.0',
      check: async () => null,
      install: async () => undefined,
      onProgress: async () => () => undefined,
    };
    expect(make({ installer }).store.getState().installer).toBe(installer);
  });
});
