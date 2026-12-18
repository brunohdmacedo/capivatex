#!/usr/bin/env node
// Baixa o binário oficial do Tectonic para apps/desktop/src-tauri/binaries/
// com o sufixo de target triple exigido pelo Tauri (externalBin).
// Uso: node scripts/fetch-tectonic.mjs [--target <triple>]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const VERSION = '0.17.0';
const OUT_DIR = new URL('../apps/desktop/src-tauri/binaries/', import.meta.url);

/** Triple do Tauri -> asset publicado pelo Tectonic. */
const ASSETS = {
  'x86_64-pc-windows-msvc': `tectonic-${VERSION}-x86_64-pc-windows-msvc.zip`,
  'x86_64-unknown-linux-gnu': `tectonic-${VERSION}-x86_64-unknown-linux-gnu.tar.gz`,
  'aarch64-unknown-linux-gnu': `tectonic-${VERSION}-aarch64-unknown-linux-musl.tar.gz`,
  'x86_64-apple-darwin': `tectonic-${VERSION}-x86_64-apple-darwin.tar.gz`,
  'aarch64-apple-darwin': `tectonic-${VERSION}-aarch64-apple-darwin.tar.gz`,
};

function hostTriple() {
  const out = execFileSync('rustc', ['-vV'], { encoding: 'utf8' });
  return /host: (\S+)/.exec(out)[1];
}

const argIdx = process.argv.indexOf('--target');
const triple = argIdx > 0 ? process.argv[argIdx + 1] : hostTriple();
const asset = ASSETS[triple];
if (!asset) {
  console.error(
    `Sem binário do Tectonic para ${triple}. Plataformas: ${Object.keys(ASSETS).join(', ')}`,
  );
  process.exit(1);
}
const exe = triple.includes('windows') ? '.exe' : '';
const dest = new URL(`tectonic-${triple}${exe}`, OUT_DIR);
if (existsSync(dest)) {
  console.log(`Já existe: ${dest.pathname}`);
  process.exit(0);
}

const url = `https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%40${VERSION}/${asset}`;
console.log(`Baixando ${url}`);
const res = await fetch(url);
if (!res.ok) throw new Error(`Download falhou: HTTP ${res.status}`);
const buf = Buffer.from(await res.arrayBuffer());
console.log(`SHA-256: ${createHash('sha256').update(buf).digest('hex')} (${buf.length} bytes)`);

const work = mkdtempSync(join(tmpdir(), 'tectonic-'));
try {
  writeFileSync(join(work, asset), buf);
  // tar do Windows 10+ (bsdtar) também extrai .zip.
  // No Windows usa o bsdtar do sistema (o tar do Git Bash não abre .zip).
  const tar =
    process.platform === 'win32'
      ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
      : 'tar';
  execFileSync(tar, ['-xf', asset], { cwd: work });
  const found = readdirSync(work).find((f) => f === `tectonic${exe}`);
  if (!found) throw new Error('Executável não encontrado no pacote');
  mkdirSync(OUT_DIR, { recursive: true });
  copyFileSync(join(work, found), dest); // copy: o temp pode estar em outro disco
  if (!exe) chmodSync(dest, 0o755);
  console.log(`OK: ${dest.pathname}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
