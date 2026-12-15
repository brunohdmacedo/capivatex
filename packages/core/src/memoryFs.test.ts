import { describe, expect, test } from 'vitest';
import { MemoryFs, buildTree } from './memoryFs';

describe('MemoryFs file operations', () => {
  async function project() {
    const fs = new MemoryFs();
    await fs.createProject('P', [
      { path: 'main.tex', content: 'x' },
      { path: 'cap/intro.tex', content: 'i' },
    ]);
    return fs;
  }

  test('moving a folder carries its files and refuses to overwrite', async () => {
    const fs = await project();
    await fs.rename('P', 'cap', 'capitulos');
    expect(await fs.readText('P', 'capitulos/intro.tex')).toBe('i');
    await expect(fs.rename('P', 'main.tex', 'capitulos/intro.tex')).rejects.toThrow(/Já existe/);
    await expect(fs.rename('P', 'capitulos', 'capitulos/sub')).rejects.toThrow();
  });

  test('rejects unsafe paths and removes folders recursively', async () => {
    const fs = await project();
    await expect(fs.writeText('P', '../x.tex', '')).rejects.toThrow(/não permitido/);
    await fs.remove('P', 'cap');
    expect((await fs.listTree('P')).map((n) => n.path)).toEqual(['main.tex']);
  });

  test('empty folders survive and the tree lists folders first', async () => {
    const fs = await project();
    await fs.createDir('P', 'img');
    const tree = await fs.listTree('P');
    expect(tree.map((n) => `${n.kind}:${n.path}`)).toEqual(['dir:cap', 'dir:img', 'file:main.tex']);
    expect(tree[1].children).toEqual([]);
  });

  test('buildTree nests deep paths', () => {
    const [a] = buildTree(['a/b/c.tex']);
    expect(a.children?.[0].children?.[0].path).toBe('a/b/c.tex');
  });
});
