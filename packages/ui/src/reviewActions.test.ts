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
  const project = await fs.createProject(`r-${Math.random()}`, [
    { path: 'main.tex', content: 'Olá, mundo cruel!' },
  ]);
  await store.getState().openProject(project);
  await store.getState().openFile('main.tex');
  return store;
};

const sel = (from: number, to: number, text: string) => ({ from, to, text });

describe('revisão', () => {
  test('without a selection it warns and opens nothing', async () => {
    const store = await setup();
    store.getState().reviewBegin('comment', sel(3, 3, ''));
    expect(store.getState().review.draft).toBeNull();
    expect(store.getState().lastError).toMatch(/Selecione/);
  });

  test('adds a comment, replies, resolves and reopens', async () => {
    const store = await setup();
    const s = () => store.getState();
    s().reviewBegin('comment', sel(5, 10, 'mundo'));
    expect(s().review.open).toBe(true);
    expect(await s().reviewSubmit('troque por Terra')).toBe(true);
    expect(s().review.draft).toBeNull();
    const [item] = s().review.items;
    expect(item).toMatchObject({
      kind: 'comment',
      quote: 'mundo',
      path: 'main.tex',
      status: 'open',
    });
    await s().reviewReply(item!.id, 'feito');
    await s().reviewSetStatus(item!.id, 'resolved');
    expect(s().review.items[0]).toMatchObject({ status: 'resolved', replies: [{ text: 'feito' }] });
    await s().reviewSetStatus(item!.id, 'open');
    expect(s().review.items[0]!.status).toBe('open');
  });

  test('an empty comment is refused and keeps the draft', async () => {
    const store = await setup();
    store.getState().reviewBegin('comment', sel(5, 10, 'mundo'));
    expect(await store.getState().reviewSubmit('  ')).toBe(false);
    expect(store.getState().review.draft).not.toBeNull();
    expect(store.getState().lastError).toMatch(/Escreva/);
  });

  test('accepting a suggestion edits the document and reloads the editor', async () => {
    const store = await setup();
    const s = () => store.getState();
    s().reviewBegin('suggestion', sel(5, 10, 'mundo'));
    await s().reviewSubmit('', 'Terra');
    const epoch = s().docsEpoch;
    expect(await s().reviewAccept(s().review.items[0]!.id)).toBe(true);
    expect(s().docs['main.tex']!.content).toBe('Olá, Terra cruel!');
    expect(s().docsEpoch).toBe(epoch + 1);
    expect(s().review.items[0]!.status).toBe('accepted');
  });

  test('accepting fails when the original text changed, leaving the text alone', async () => {
    const store = await setup();
    const s = () => store.getState();
    s().reviewBegin('suggestion', sel(5, 10, 'mundo'));
    await s().reviewSubmit('', 'Terra');
    s().editActive('Olá, planeta cruel!');
    expect(await s().reviewAccept(s().review.items[0]!.id)).toBe(false);
    expect(s().docs['main.tex']!.content).toBe('Olá, planeta cruel!');
    expect(s().review.items[0]!.status).toBe('open');
    expect(s().lastError).toMatch(/mudou ou sumiu/);
  });

  test('comments are kept per project and deletable', async () => {
    const store = await setup();
    const s = () => store.getState();
    s().reviewBegin('comment', sel(0, 3, 'Olá'));
    await s().reviewSubmit('x');
    await s().reviewDelete(s().review.items[0]!.id);
    expect(s().review.items).toEqual([]);
  });
});
