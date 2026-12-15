import { describe, expect, test } from 'vitest';
import { MemoryFs, type Platform } from 'capivatex-core';
import { createAppStore } from './store';

const setup = async () => {
  const fs = new MemoryFs();
  const platform: Platform = {
    kind: 'web',
    fs,
    compiler: {
      detectEngines: async () => [],
      compile: async () => ({ success: false, log: '', durationMs: 0 }),
    },
  };
  const store = createAppStore(platform);
  const project = await fs.createProject(`h-${Math.random()}`, [
    { path: 'main.tex', content: 'um\ndois' },
    { path: 'extra.tex', content: 'extra' },
  ]);
  await store.getState().openProject(project);
  return { store, fs, root: project.root };
};

describe('histórico de versões', () => {
  test('saves a named version, diffs against the current state and restores everything', async () => {
    const { store, fs, root } = await setup();
    const s = () => store.getState();
    await s().historySave('v1');
    // Edita um arquivo, remove outro e cria um novo.
    await fs.writeText(root, 'main.tex', 'um\nDOIS\ntrês');
    await fs.remove(root, 'extra.tex');
    await fs.writeText(root, 'novo.tex', 'novo');
    await s().refreshTree();

    const [v1] = await s().historyList();
    expect(v1).toMatchObject({ label: 'v1', files: 2 });
    const { files } = await s().historyCompare(v1!.id);
    expect(files.map((f) => [f.path, f.change])).toEqual([
      ['extra.tex', 'removed'],
      ['main.tex', 'modified'],
      ['novo.tex', 'added'],
    ]);

    expect(await s().historyRestore(v1!.id)).toBe(true);
    expect(await fs.readText(root, 'main.tex')).toBe('um\ndois');
    expect(await fs.readText(root, 'extra.tex')).toBe('extra');
    await expect(fs.readText(root, 'novo.tex')).rejects.toThrow();
    // Antes de restaurar, o estado perdido virou uma versão.
    const labels = (await s().historyList()).map((m) => m.label);
    expect(labels).toContain('Antes de restaurar');
  });

  test('restores a single file and refreshes the open editor buffer', async () => {
    const { store, fs, root } = await setup();
    const s = () => store.getState();
    await s().historySave('base');
    await s().openFile('main.tex');
    s().editActive('texto novo');
    await s().saveAll();
    const [base] = (await s().historyList()).filter((m) => m.label === 'base');
    await fs.writeText(root, 'extra.tex', 'mexido');
    const before = s().docsEpoch;
    expect(await s().historyRestore(base!.id, 'main.tex')).toBe(true);
    expect(s().docsEpoch).toBe(before + 1); // o editor recarrega
    expect(s().docs['main.tex']).toEqual({ content: 'um\ndois', dirty: false });
    expect(await fs.readText(root, 'extra.tex')).toBe('mexido'); // só o arquivo pedido
  });

  test('automatic snapshots are throttled and skip unchanged content', async () => {
    const { store } = await setup();
    await store.getState().historyAutoSnapshot();
    await store.getState().historyAutoSnapshot();
    const list = await store.getState().historyList();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ auto: true, label: '' });
  });

  test('restoring a missing file reports an error instead of changing anything', async () => {
    const { store, fs, root } = await setup();
    await store.getState().historySave('v');
    const [v] = await store.getState().historyList();
    expect(await store.getState().historyRestore(v!.id, 'nao-existe.tex')).toBe(false);
    expect(await fs.readText(root, 'main.tex')).toBe('um\ndois');
  });
});
