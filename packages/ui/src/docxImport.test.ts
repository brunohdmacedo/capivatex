import { zipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { MemStore, StoreFs, type Platform } from 'capivatex-core';
import { createAppStore } from './store';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const enc = (s: string) => new TextEncoder().encode(s);
const platform = (): Platform => ({
  kind: 'web',
  fs: new StoreFs(new MemStore()),
  compiler: {
    detectEngines: async () => [],
    compile: async () => ({ success: false, log: '', durationMs: 0 }),
  },
});

describe('importar Word', () => {
  test('creates a project with main.tex and opens it', async () => {
    const docx = zipSync({
      'word/document.xml': enc(
        `<w:document ${W}><w:body><w:p><w:r><w:t>Olá do Word</w:t></w:r></w:p></w:body></w:document>`,
      ),
    });
    const p = platform();
    const s = createAppStore(p);
    await s.getState().importDocx('Meu Word', docx);
    expect(s.getState().lastError).toBeNull();
    expect(s.getState().project?.name).toBe('Meu Word');
    const tex = await p.fs.readText(s.getState().project!.root, 'main.tex');
    expect(tex).toContain('Olá do Word');
  });

  test('a broken file reports an error and creates nothing', async () => {
    const s = createAppStore(platform());
    await s.getState().importDocx('Ruim', enc('não é docx'));
    expect(s.getState().lastError).toMatch(/inválido/);
    expect(s.getState().project).toBeNull();
  });
});
