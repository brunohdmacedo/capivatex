#!/usr/bin/env node
// Põe a versão X.Y.Z em todos os lugares que o instalador lê. Uso: node scripts/versao.mjs 1.5.0
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const v = process.argv[2] ?? '';
if (!/^\d+\.\d+\.\d+(-(alpha|beta|rc)\.\d+)?$/.test(v)) {
  console.error(`Versão inválida: "${v}". Use algo como 1.5.0 (ou 1.6.0-rc.1).`);
  process.exit(1);
}
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const edit = (p, fn) => {
  const file = at(p);
  const before = readFileSync(file, 'utf8');
  const after = fn(before);
  if (after === before) console.log(`= ${p} (já em ${v})`);
  else {
    writeFileSync(file, after);
    console.log(`+ ${p}`);
  }
};
const json = (s) => s.replace(/("version"\s*:\s*")[^"]+(")/, `$1${v}$2`);
for (const p of [
  'package.json',
  'apps/desktop/package.json',
  'apps/desktop/src-tauri/tauri.conf.json',
])
  edit(p, json);
edit('apps/desktop/src-tauri/Cargo.toml', (s) =>
  s.replace(/^version = "[^"]+"/m, `version = "${v}"`),
);
