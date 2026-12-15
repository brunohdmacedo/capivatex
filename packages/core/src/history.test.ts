import { describe, expect, test } from 'vitest';
import { MemoryBlobStore } from './blobStore';
import { ProjectHistory } from './history';

const make = (maxAuto?: number) => {
  let t = 1000;
  const store = new MemoryBlobStore();
  return { store, history: new ProjectHistory(store, 'p1', { maxAuto, now: () => (t += 10) }) };
};

describe('ProjectHistory', () => {
  test('saves, lists newest first and loads the exact files back', async () => {
    const { history } = make();
    await history.save({ 'main.tex': 'um' }, { auto: true });
    const b = await history.save(
      { 'main.tex': 'dois', 'refs.bib': '@a{}' },
      { label: ' Entrega ' },
    );
    const list = await history.list();
    expect(list.map((m) => m.label)).toEqual(['Entrega', '']);
    expect(list[0]).toMatchObject({ files: 2, auto: false });
    expect(await history.load(b!.id)).toEqual({ 'main.tex': 'dois', 'refs.bib': '@a{}' });
  });

  test('skips identical content unless forced, and ignores key order', async () => {
    const { history } = make();
    await history.save({ a: '1', b: '2' }, { auto: true });
    expect(await history.save({ b: '2', a: '1' }, { auto: true })).toBeNull();
    expect(await history.save({ a: '1', b: '2' }, { label: 'marco', force: true })).not.toBeNull();
    expect(await history.list()).toHaveLength(2);
  });

  test('prunes old automatic versions but never named ones', async () => {
    const { history, store } = make(3);
    await history.save({ f: 'nomeada' }, { label: 'v1' });
    for (let i = 0; i < 6; i++) await history.save({ f: `auto ${i}` }, { auto: true });
    const list = await history.list();
    expect(list.filter((m) => m.auto)).toHaveLength(3);
    expect(list.some((m) => m.label === 'v1')).toBe(true);
    expect((await store.keys('history/p1/s/')).length).toBe(4);
  });

  test('concurrent saves do not lose versions', async () => {
    const { history } = make();
    await Promise.all(
      Array.from({ length: 8 }, (_, i) => history.save({ f: String(i) }, { auto: true })),
    );
    expect(await history.list()).toHaveLength(8);
  });

  test('remove, rename and projects stay isolated', async () => {
    const { history, store } = make();
    const other = new ProjectHistory(store, 'p2');
    const a = await history.save({ f: 'x' });
    await other.save({ f: 'y' });
    await history.rename(a!.id, 'Final');
    expect((await history.list())[0]!.label).toBe('Final');
    await history.remove(a!.id);
    expect(await history.list()).toEqual([]);
    expect(await other.list()).toHaveLength(1);
    await expect(history.load(a!.id)).rejects.toThrow(/não encontrada/);
  });

  test('a corrupted index starts over instead of throwing', async () => {
    const { history, store } = make();
    await store.put('history/p1/index', new TextEncoder().encode('{not json'));
    expect(await history.list()).toEqual([]);
    expect(await history.save({ f: 'x' })).not.toBeNull();
  });
});
