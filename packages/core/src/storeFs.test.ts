import { strToU8, zipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { MemStore, StoreFs, type BlobStore } from './storeFs';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('StoreFs', () => {
  test('lists only projects, sorted, and keeps them apart', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('Beta', [{ path: 'main.tex', content: 'b' }]);
    await fs.createProject('Alfa', [{ path: 'main.tex', content: 'a' }]);
    expect((await fs.listProjects()).map((p) => p.root)).toEqual(['Alfa', 'Beta']);
    expect(await fs.readText('Alfa', 'main.tex')).toBe('a');
    await expect(fs.createProject('alfa')).rejects.toThrow(/Já existe/);
    await expect(fs.createProject('../fora')).rejects.toThrow(/inválido/);
  });

  test('build output is hidden from the tree but readable by absolute path', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('P', [{ path: 'main.tex', content: 'x' }]);
    await fs.writeBinary('P', '.capivatex/build/main.pdf', bytes('%PDF'), true);
    expect((await fs.listTree('P')).map((n) => n.path)).toEqual(['main.tex']);
    expect(
      new TextDecoder().decode(await fs.readBinaryAbsolute('P/.capivatex/build/main.pdf')),
    ).toBe('%PDF');
    await expect(fs.writeBinary('P', '.capivatex/build/main.pdf', bytes('y'))).rejects.toThrow(
      /Já existe/,
    );
  });

  test('a case-only rename is not a conflict', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('P', [{ path: 'Main.tex', content: 'x' }]);
    await fs.rename('P', 'Main.tex', 'main.tex');
    expect((await fs.listTree('P')).map((n) => n.path)).toEqual(['main.tex']);
  });

  test('a rename that fails midway keeps the original files', async () => {
    const inner = new MemStore();
    let puts = 0;
    const flaky: BlobStore = {
      keys: (p) => inner.keys(p),
      get: (k) => inner.get(k),
      delete: (k) => inner.delete(k),
      put: async (k, d) => {
        if (k.includes('/novo/') && ++puts === 2) throw new Error('disco cheio');
        return inner.put(k, d);
      },
    };
    const fs = new StoreFs(flaky);
    await fs.createProject('P', [
      { path: 'cap/a.tex', content: 'a' },
      { path: 'cap/b.tex', content: 'b' },
    ]);
    await expect(fs.rename('P', 'cap', 'novo')).rejects.toThrow(/disco cheio/);
    expect(await fs.readText('P', 'cap/a.tex')).toBe('a');
    expect(await fs.readText('P', 'cap/b.tex')).toBe('b');
  });

  test('deleteProject removes every file of that project only', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('A');
    await fs.createProject('AB');
    await fs.deleteProject('A');
    expect((await fs.listProjects()).map((p) => p.root)).toEqual(['AB']);
  });

  test('the internal folder is off limits to user writes, imports and renames', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('P', [{ path: 'main.tex', content: 'x' }]);
    await expect(fs.createFile('P', 'x/.capivatex/project')).rejects.toThrow(/não permitido/);
    await expect(fs.writeText('P', '.capivatex/project', '')).rejects.toThrow(/não permitido/);
    await expect(fs.rename('P', 'main.tex', '.capivatex/main.tex')).rejects.toThrow(
      /não permitido/,
    );
    await expect(fs.remove('P', '.capivatex')).rejects.toThrow(/não permitido/);
    const zip = zipSync({
      'main.tex': strToU8('z'),
      'sub/.capivatex/project': strToU8('1'),
    });
    await fs.importZip('Z', zip);
    expect((await fs.listProjects()).map((p) => p.root)).toEqual(['P', 'Z']);
    expect((await fs.listTree('Z')).map((n) => n.path)).toEqual(['main.tex']);
  });

  test('a file cannot become the parent of another path', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('P', [
      { path: 'a.tex', content: 'x' },
      { path: 'b.tex', content: 'y' },
    ]);
    await expect(fs.createFile('P', 'a.tex/c.tex')).rejects.toThrow(/Já existe/);
    await expect(fs.createDir('P', 'a.tex/d')).rejects.toThrow(/Já existe/);
    await expect(fs.rename('P', 'b.tex', 'a.tex/b.tex')).rejects.toThrow(/Já existe/);
  });

  test('a creation that fails midway leaves no project and frees the name', async () => {
    const inner = new MemStore();
    let fail = true;
    const flaky: BlobStore = {
      keys: (p) => inner.keys(p),
      get: (k) => inner.get(k),
      delete: (k) => inner.delete(k),
      put: async (k, d) => {
        if (fail && k.endsWith('b.tex')) throw new Error('cota excedida');
        return inner.put(k, d);
      },
    };
    const fs = new StoreFs(flaky);
    const files = [
      { path: 'a.tex', content: 'a' },
      { path: 'b.tex', content: 'b' },
    ];
    await expect(fs.createProject('P', files)).rejects.toThrow(/cota/);
    expect(await fs.listProjects()).toEqual([]);
    fail = false;
    await fs.createProject('P', files);
    expect(await fs.readText('P', 'b.tex')).toBe('b');
  });

  test('build output for a deleted project is refused instead of orphaned', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('P');
    await fs.deleteProject('P');
    await expect(
      fs.writeBinary('P', '.capivatex/build/main.pdf', bytes('%PDF'), true),
    ).rejects.toThrow(/não encontrado/);
  });
});
