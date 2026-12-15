import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHANGELOG } from './data/changelog';

const json = JSON.parse(
  readFileSync(resolve(__dirname, '../../../docs/changelog.json'), 'utf8'),
) as { entries: unknown[] };

describe('changelog', () => {
  it('o arquivo do app é gerado do changelog.json do site (rode pnpm sync:changelog)', () => {
    expect(CHANGELOG).toEqual(json.entries);
  });

  it('cada entrada tem versão única, data ISO, origem e itens', () => {
    const versions = new Set<string>();
    for (const e of CHANGELOG) {
      expect(versions.has(e.version)).toBe(false);
      versions.add(e.version);
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e.scope.length).toBeGreaterThan(0);
      expect(e.items.length).toBeGreaterThan(0);
    }
  });
});
