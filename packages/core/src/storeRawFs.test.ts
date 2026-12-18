import { describe, expect, test } from 'vitest';
import { MemStore, StoreFs } from './storeFs';
import { StoreRawFs } from './storeRawFs';

const bytes = (s: string) => new TextEncoder().encode(s);

async function setup() {
  const store = new MemStore();
  const fs = new StoreFs(store);
  await fs.createProject('P', [{ path: 'main.tex', content: 'x' }]);
  return { fs, raw: new StoreRawFs(store) };
}

describe('StoreRawFs', () => {
  test('sees .git but hides it from the tree, and never exposes .capivatex', async () => {
    const { fs, raw } = await setup();
    await raw.write('P', '.git/HEAD', bytes('ref: refs/heads/main\n'));
    expect(await raw.readdir('P', '')).toEqual(['.git', 'main.tex']);
    expect((await fs.listTree('P')).map((n) => n.path)).toEqual(['main.tex']);
    await expect(raw.read('P', '.capivatex/project')).rejects.toThrow(/não permitido/);
    expect((await raw.stat('P', '.git'))?.kind).toBe('dir');
  });

  test('the stamp changes whenever the content changes, even with the same size', async () => {
    const { raw } = await setup();
    const before = await raw.stat('P', 'main.tex');
    await raw.write('P', 'main.tex', bytes('y'));
    const after = await raw.stat('P', 'main.tex');
    expect(after?.size).toBe(before?.size);
    expect(after?.mtimeMs).not.toBe(before?.mtimeMs);
  });

  test('folders: mkdir, rmdir only when empty, ENOENT codes', async () => {
    const { raw } = await setup();
    await raw.mkdir('P', 'refs/heads');
    expect((await raw.stat('P', 'refs/heads'))?.kind).toBe('dir');
    expect(await raw.readdir('P', 'refs/heads')).toEqual([]);
    await raw.write('P', 'refs/heads/main', bytes('abc'));
    await expect(raw.remove('P', 'refs/heads')).rejects.toMatchObject({ code: 'ENOTEMPTY' });
    await raw.remove('P', 'refs/heads/main');
    await raw.remove('P', 'refs/heads');
    expect(await raw.stat('P', 'refs/heads')).toBeNull();
    await expect(raw.read('P', 'nada')).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(raw.readdir('P', 'nada')).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
