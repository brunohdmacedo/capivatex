import { beforeEach, describe, expect, test } from 'vitest';
import { MemStore, MemoryKeyValue, StoreFs, type Platform } from 'capivatex-core';
import { createAppStore } from './store';

const storage = new MemoryKeyValue();

const platform = (): Platform => ({
  kind: 'web',
  fs: new StoreFs(new MemStore()),
  compiler: {
    detectEngines: async () => [],
    compile: async () => ({ success: false, log: '', durationMs: 0 }),
  },
});

beforeEach(() => {
  for (const [k] of [...storage.entries()]) storage.removeItem(k);
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

async function openProject(s: ReturnType<typeof createAppStore>) {
  await s.getState().createProject('fig');
  const p = s.getState().projects[0]!;
  await s.getState().openProject(p);
}

describe('figuras TikZ', () => {
  test('pedido de inserção ganha um número novo a cada vez e some ao ser atendido', () => {
    const s = createAppStore(platform());
    s.getState().tikzInsert('\\begin{tikzpicture}\\end{tikzpicture}', ['\\usepackage{tikz}']);
    expect(s.getState().tikz.insert).toMatchObject({ n: 1, preamble: ['\\usepackage{tikz}'] });
    s.getState().tikzInsertDone();
    expect(s.getState().tikz.insert).toBeNull();
    s.getState().tikzInsert('x', []);
    expect(s.getState().tikz.insert?.n).toBe(1);
  });

  test('salva, lista, lê e apaga figuras na pasta figuras/', async () => {
    const s = createAppStore(platform());
    await openProject(s);
    expect(s.getState().tikzLibrary()).toEqual([]);
    expect(await s.getState().tikzSave('seno', '\\begin{tikzpicture}\\end{tikzpicture}')).toBe(
      true,
    );
    expect(s.getState().tikzLibrary()).toEqual(['seno']);
    expect(await s.getState().tikzRead('seno')).toContain('tikzpicture');
    expect(await s.getState().tikzRemove('seno')).toBe(true);
    expect(s.getState().tikzLibrary()).toEqual([]);
  });

  test('nome inválido é recusado com aviso', async () => {
    const s = createAppStore(platform());
    await openProject(s);
    expect(await s.getState().tikzSave('a/b', 'x')).toBe(false);
    expect(s.getState().lastError).toMatch(/inválido/);
  });
});
