import { describe, expect, test } from 'vitest';
import { MemoryBlobStore } from './blobStore';
import { applySuggestion, locateItem, ProjectReview, sanitizeReviewItems } from './review';

const base = {
  path: 'main.tex',
  kind: 'comment' as const,
  from: 6,
  to: 11,
  quote: 'mundo',
  text: 'ok',
  author: 'Ana',
};

describe('locateItem', () => {
  test('keeps the position while the quote is still there', () => {
    expect(locateItem('olá, mundo!', { from: 5, to: 10, quote: 'mundo' })).toEqual({
      from: 5,
      to: 10,
    });
  });

  test('follows the quote after text is inserted before it', () => {
    expect(locateItem('PREFIXO olá, mundo!', { from: 5, to: 10, quote: 'mundo' })).toEqual({
      from: 13,
      to: 18,
    });
  });

  test('picks the occurrence nearest to the original position', () => {
    const text = 'mundo ... mundo ... mundo';
    expect(locateItem(text, { from: 11, to: 16, quote: 'mundo' })).toEqual({ from: 10, to: 15 });
  });

  test('returns null when the quote is gone or empty', () => {
    expect(locateItem('nada aqui', { from: 0, to: 5, quote: 'mundo' })).toBeNull();
    expect(locateItem('x', { from: 0, to: 0, quote: '' })).toBeNull();
  });
});

describe('applySuggestion', () => {
  const item = {
    ...base,
    kind: 'suggestion' as const,
    replacement: 'Terra',
    id: 'a',
    at: 1,
    status: 'open' as const,
    replies: [],
  };
  test('replaces the located text', () => {
    expect(applySuggestion('olá, mundo!', item)).toBe('olá, Terra!');
    expect(applySuggestion('XX olá, mundo!', item)).toBe('XX olá, Terra!');
  });
  test('refuses when the original text changed or the item is a comment', () => {
    expect(applySuggestion('olá, planeta', item)).toBeNull();
    expect(applySuggestion('mundo', { ...item, kind: 'comment' })).toBeNull();
  });
});

describe('ProjectReview', () => {
  test('adds, updates, removes and keeps projects separate', async () => {
    const store = new MemoryBlobStore();
    const review = new ProjectReview(store, 'p1');
    const other = new ProjectReview(store, 'p2');
    const a = await review.add(base);
    await review.add({ ...base, path: 'b.tex' });
    await other.add(base);
    await review.update(a.id, (i) => ({
      ...i,
      status: 'resolved',
      replies: [{ author: 'Bo', text: 'feito', at: 2 }],
    }));
    const list = await review.list();
    expect(list).toHaveLength(2);
    expect(list.find((i) => i.id === a.id)).toMatchObject({
      status: 'resolved',
      replies: [{ text: 'feito' }],
    });
    await review.removeForPath('b.tex');
    expect((await review.list()).map((i) => i.path)).toEqual(['main.tex']);
    await review.remove(a.id);
    expect(await review.list()).toEqual([]);
    expect(await other.list()).toHaveLength(1);
  });

  test('concurrent adds keep every item with unique ids', async () => {
    const review = new ProjectReview(new MemoryBlobStore(), 'p');
    const added = await Promise.all(
      Array.from({ length: 10 }, (_, i) => review.add({ ...base, text: `c${i}` })),
    );
    expect(new Set(added.map((i) => i.id)).size).toBe(10);
    expect(await review.list()).toHaveLength(10);
  });

  test('rejects an empty comment but allows a suggestion without explanation', async () => {
    const review = new ProjectReview(new MemoryBlobStore(), 'p');
    await expect(review.add({ ...base, text: '  ' })).rejects.toThrow(/Escreva/);
    await expect(
      review.add({ ...base, kind: 'suggestion', replacement: 'x', text: '' }),
    ).resolves.toBeDefined();
  });
});

describe('sanitizeReviewItems', () => {
  test('drops malformed entries and clamps sizes', () => {
    const out = sanitizeReviewItems([
      {
        id: 'a',
        path: 'x.tex',
        kind: 'comment',
        status: 'open',
        text: 'y'.repeat(9999),
        from: 'z',
      },
      { id: 5, path: 'x', status: 'open' },
      { id: 'b', path: 'x.tex', status: 'bogus' },
      null,
      'str',
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'a', from: 0, author: '—' });
    expect(out[0]!.text).toHaveLength(4000);
    expect(sanitizeReviewItems({ not: 'array' })).toEqual([]);
  });
});
