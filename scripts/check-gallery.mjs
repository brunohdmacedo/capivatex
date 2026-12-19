#!/usr/bin/env node
// Compila cada figura da galeria (packages/core/src/tikz/gallery.ts) com o Tectonic e lista as que falham.
// Uso: node scripts/check-gallery.mjs [id ...]   (sem ids, compila todas)
//      GALLERY_PNG=1 gera também um PNG por figura em .gallery-check/ (precisa de pdftoppm)
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { GALLERY } from '../packages/core/src/tikz/gallery.ts';

const BIN = new URL('../apps/desktop/src-tauri/binaries/', import.meta.url).pathname;
const tectonic = readdirSync(BIN).find((f) => f.startsWith('tectonic-') && !f.endsWith('.sig'));
if (!tectonic) {
  console.error('Tectonic não encontrado: rode `pnpm fetch:tectonic`.');
  process.exit(2);
}
const OUT = new URL('../.gallery-check/', import.meta.url).pathname;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const only = process.argv.slice(2);
const list = only.length ? GALLERY.filter((g) => only.includes(g.id)) : GALLERY;
let bad = 0;
for (const g of list) {
  const tex = `\\documentclass[a5paper]{article}\n${g.preamble.join('\n')}\n\\pagestyle{empty}\n\\begin{document}\n\\vspace*{1cm}\n${g.code}\n\\end{document}\n`;
  const file = join(OUT, `${g.id}.tex`);
  writeFileSync(file, tex);
  const r = spawnSync(join(BIN, tectonic), ['-X', 'compile', '--keep-logs', '-o', OUT, file], {
    encoding: 'utf8',
    timeout: 240000,
  });
  const ok = r.status === 0 && existsSync(join(OUT, `${g.id}.pdf`));
  if (!ok) bad += 1;
  console.log(`${ok ? 'OK    ' : 'FALHOU'} ${g.id}`);
  if (!ok)
    console.log(
      (r.stderr || '')
        .split('\n')
        .filter((l) => /error|!|l\.\d+|Undefined|Missing/i.test(l))
        .slice(0, 8)
        .join('\n'),
    );
  if (ok && process.env.GALLERY_PNG)
    spawnSync('pdftoppm', [
      '-png',
      '-r',
      '80',
      '-singlefile',
      join(OUT, `${g.id}.pdf`),
      join(OUT, g.id),
    ]);
}
console.log(`\n${list.length - bad}/${list.length} compilam.`);
process.exit(bad ? 1 : 0);
