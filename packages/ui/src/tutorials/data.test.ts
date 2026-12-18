import { describe, expect, test } from 'vitest';
import { LESSONS, VIDEOS, thumbUrl, watchUrl } from './data';

describe('tutoriais', () => {
  test('vídeos têm código de 11 caracteres, sem repetição, e links do YouTube', () => {
    const ids = VIDEOS.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const v of VIDEOS) {
      expect(v.id).toMatch(/^[\w-]{11}$/);
      expect(v.title.length).toBeGreaterThan(5);
    }
    expect(watchUrl('abcdefghijk')).toBe('https://www.youtube.com/watch?v=abcdefghijk');
    expect(thumbUrl('abcdefghijk')).toMatch(/^https:\/\/i\.ytimg\.com\/vi\/abcdefghijk\//);
  });

  test('lições têm texto nos dois idiomas, exemplo e ambientes bem fechados', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const l of LESSONS) {
      expect(l.pt.title && l.en.title && l.pt.text && l.en.text).toBeTruthy();
      const opens = [...l.snippet.matchAll(/\\begin\{(\w+)\}/g)].map((m) => m[1]);
      const closes = [...l.snippet.matchAll(/\\end\{(\w+)\}/g)].map((m) => m[1]);
      expect(opens.sort()).toEqual(closes.sort());
    }
  });
});
