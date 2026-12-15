import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { exportFileName, exportProjectZip } from './exportProject';
import { MemStore, StoreFs } from './storeFs';

describe('exportProjectZip', () => {
  test('zips the visible files only, keeping folders', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('P', [
      { path: 'main.tex', content: 'm' },
      { path: 'cap/intro.tex', content: 'i' },
    ]);
    await fs.writeBinary('P', '.capivatex/build/main.pdf', new Uint8Array([1]), true);
    const files = unzipSync(await exportProjectZip(fs, 'P'));
    expect(Object.keys(files).sort()).toEqual(['cap/intro.tex', 'main.tex']);
    expect(strFromU8(files['cap/intro.tex']!)).toBe('i');
  });

  test('file names drop characters that are invalid on Windows', () => {
    expect(exportFileName('Tese: v2/final', 'zip')).toBe('Tese_ v2_final.zip');
    expect(exportFileName('  ', 'pdf')).toBe('projeto.pdf');
  });
});

describe('overleafFields', () => {
  test('encodes the zip as a data URI and refuses oversized projects', async () => {
    const { overleafFields } = await import('./exportProject');
    const fields = overleafFields(new Uint8Array([80, 75, 3, 4]), 'lualatex');
    expect(fields.snip_uri).toBe('data:application/zip;base64,UEsDBA==');
    expect(fields.engine).toBe('lualatex');
    expect(() => overleafFields(new Uint8Array(9 * 1024 * 1024))).toThrow(/grande demais/);
  });
});
