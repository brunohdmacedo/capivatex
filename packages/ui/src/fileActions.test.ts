import { describe, expect, test } from 'vitest';
import { MemoryFs, type Platform } from 'capivatex-core';
import { createAppStore } from './store';
import { filterPackages } from './components/PackagesDialog';
import { projectNameFromZip } from './components/ProjectPicker';

async function openProject() {
  const fs = new MemoryFs();
  const platform: Platform = {
    kind: 'web',
    fs,
    compiler: { detectEngines: async () => [], compile: () => new Promise(() => {}) },
  };
  const store = createAppStore(platform);
  store.getState().updateSettings({ autoCompile: false });
  await store.getState().createProject('P', [
    { path: 'main.tex', content: '\\input{cap/intro}' },
    { path: 'cap/intro.tex', content: 'intro' },
  ]);
  return { store, fs };
}

describe('file manager actions', () => {
  test('creating a .tex file opens it', async () => {
    const { store } = await openProject();
    expect(await store.getState().createFileIn('cap', 'novo.tex')).toBe(true);
    expect(store.getState().activePath).toBe('cap/novo.tex');
    expect(
      store
        .getState()
        .tree.find((n) => n.path === 'cap')
        ?.children?.map((c) => c.path),
    ).toContain('cap/novo.tex');
  });

  test('invalid names are rejected with a message and nothing is created', async () => {
    const { store } = await openProject();
    expect(await store.getState().createFileIn('', 'a/b.tex')).toBe(false);
    expect(store.getState().lastError).toMatch(/não pode conter/);
  });

  test('an autosave racing a rename never recreates the old path', async () => {
    const { store, fs } = await openProject();
    await store.getState().openFile('cap/intro.tex');
    store.getState().editActive('v1');
    // Gravação lenta (10 ms) e renomeação rápida (5 ms): um salvamento iniciado no meio da
    // renomeação terminaria depois dela e recriaria o caminho antigo.
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const write = fs.writeText.bind(fs);
    fs.writeText = async (...args) => (await sleep(10), write(...args));
    const rename = fs.rename.bind(fs);
    fs.rename = async (...args) => (await sleep(5), rename(...args));
    const renaming = store.getState().renamePath('cap/intro.tex', 'cap/introducao.tex');
    await sleep(12); // a renomeação já gravou v1 e está movendo o arquivo
    store.getState().editActive('v2');
    const saving = store.getState().saveAll();
    await Promise.all([renaming, saving]);
    await store.getState().saveAll();
    const root = store.getState().project!.root;
    expect(await fs.readText(root, 'cap/introducao.tex')).toBe('v2');
    await expect(fs.readText(root, 'cap/intro.tex')).rejects.toThrow();
  });

  test('moving a folder keeps open tabs, unsaved text and the main file in sync', async () => {
    const { store, fs } = await openProject();
    await store.getState().openFile('cap/intro.tex');
    store.getState().editActive('intro editada');
    store.getState().setMainFile('cap/intro.tex');
    expect(await store.getState().renamePath('cap', 'capitulos')).toBe(true);
    const s = store.getState();
    expect(s.activePath).toBe('capitulos/intro.tex');
    expect(s.mainFile).toBe('capitulos/intro.tex');
    expect(await fs.readText('P', 'capitulos/intro.tex')).toBe('intro editada');
  });

  test('a folder cannot be moved into itself', async () => {
    const { store } = await openProject();
    expect(await store.getState().renamePath('cap', 'cap/sub/cap')).toBe(false);
  });

  test('deleting the active main file clears it', async () => {
    const { store } = await openProject();
    expect(store.getState().mainFile).toBe('main.tex');
    await store.getState().deletePath('main.tex');
    expect(store.getState().mainFile).toBeNull();
    expect(store.getState().activePath).toBeNull();
  });

  test('uploads write binary files and refuse to overwrite', async () => {
    const { store } = await openProject();
    const png = new Uint8Array([137, 80, 78, 71]);
    expect(await store.getState().uploadFiles('img', [{ name: 'a.png', data: png }])).toBe(1);
    expect(await store.getState().uploadFiles('img', [{ name: 'a.png', data: png }])).toBe(0);
    expect(store.getState().lastError).toMatch(/Já existe/);
  });
});

describe('helpers', () => {
  test('package search ranks exact and prefix matches first', () => {
    const list = [
      { id: 'pgfplots', title: 'Plots in TikZ', installed: false },
      { id: 'tikz-cd', title: 'Diagrams', installed: false },
      { id: 'tikz', title: 'Graphics', installed: true },
    ];
    expect(filterPackages(list, 'tikz', false).map((p) => p.id)).toEqual([
      'tikz',
      'tikz-cd',
      'pgfplots',
    ]);
    expect(filterPackages(list, '', true).map((p) => p.id)).toEqual(['tikz']);
  });

  test('project names derived from ZIP files are valid', () => {
    expect(projectNameFromZip('Meu Artigo (1).zip')).toBe('Meu Artigo 1');
    expect(projectNameFromZip('.zip')).toBe('Projeto importado');
  });
});
