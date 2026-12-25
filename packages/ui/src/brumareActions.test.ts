import { describe, expect, test, vi } from 'vitest';
import type { Platform } from 'capivatex-core';
import { createBrumareActions } from './brumareActions';
import type { AppState } from './store';

function setup() {
  vi.stubGlobal('window', {
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  const publish = vi.fn(async () => undefined);
  let received: ((e: { project: string; root: string; name: string }) => void) | undefined;
  const platform = {
    kind: 'desktop',
    brumare: {
      publish,
      onReceived: async (cb: typeof received) => {
        received = cb;
        return () => undefined;
      },
    },
  } as unknown as Platform;
  const state = {
    projects: [
      { name: 'Tese', root: '/p/Tese' },
      { name: 'Artigo', root: '/p/Artigo' },
    ],
    project: { name: 'Tese', root: '/p/Tese' },
    projectIndex: { brumareCited: ['fig-dos'] },
    lastNotice: null,
    loadProjects: vi.fn(),
    refreshTree: vi.fn(async () => undefined),
    reloadFromDisk: vi.fn(async () => undefined),
    refreshProjectIndex: vi.fn(async () => undefined),
  } as unknown as AppState;
  const set = (p: Partial<AppState>) => Object.assign(state, p);
  const actions = createBrumareActions(platform, set, () => state, vi.fn());
  return {
    actions,
    publish,
    state,
    fire: (e: Parameters<NonNullable<typeof received>>[0]) => received?.(e),
  };
}

describe('ponte do BrUMaRe no desktop', () => {
  test('publica os projetos e as figuras citadas só do aberto', async () => {
    const { actions, publish } = setup();
    await actions.brumareSync();
    expect(publish).toHaveBeenCalledWith([
      { name: 'Tese', root: '/p/Tese', cited: ['fig-dos'] },
      { name: 'Artigo', root: '/p/Artigo', cited: [] },
    ]);
  });

  test('figura recebida no projeto aberto atualiza a árvore e avisa', async () => {
    const { actions, state, fire } = setup();
    const off = actions.brumareWatch();
    await new Promise((r) => setTimeout(r, 0));
    fire({ project: 'Tese', root: '/p/Tese', name: 'fig-dos.png' });
    await new Promise((r) => setTimeout(r, 0));
    expect(state.reloadFromDisk).toHaveBeenCalled();
    expect(state.lastNotice).toBe('BrUMaRe → fig-dos.png');
    off();
  });
});
