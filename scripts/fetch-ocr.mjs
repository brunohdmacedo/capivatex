#!/usr/bin/env node
// Prepara o OCR local (Tesseract em WebAssembly) para a versão web e o app desktop:
//   1. copia o worker e os núcleos LSTM do pacote tesseract.js (npm, já instalado);
//   2. baixa os dados de idioma (tessdata_fast, Apache-2.0) com SHA-256 conferido.
// Nada é enviado a servidores: depois disso o reconhecimento roda 100% no aparelho.
// Uso: node scripts/fetch-ocr.mjs [--force]
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const force = process.argv.includes('--force');
const TARGETS = ['apps/web/public/ocr', 'apps/desktop/public/ocr'].map((p) => join(root, p));
const LANGS = {
  por: 'c4932b937207a9514b7514d518b931a99938c02a28a5a5a553f8599ed58b7deb',
  eng: '7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2',
};
const TESSDATA = 'https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main';
const CORES = [
  'tesseract-core-relaxedsimd-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-lstm.wasm.js',
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const requireFromUi = createRequire(join(root, 'packages', 'ui', 'package.json'));
const tessDir = dirname(requireFromUi.resolve('tesseract.js/package.json'));
const coreDir = dirname(
  createRequire(join(tessDir, 'package.json')).resolve('tesseract.js-core/package.json'),
);

async function langData(lang) {
  const cache = join(root, 'node_modules', '.cache', 'capivatex-ocr');
  const file = join(cache, `${lang}.traineddata`);
  if (existsSync(file) && sha256(readFileSync(file)) === LANGS[lang]) return readFileSync(file);
  const res = await fetch(`${TESSDATA}/${lang}.traineddata`);
  if (!res.ok) throw new Error(`Falha ao baixar ${lang}.traineddata: HTTP ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (sha256(data) !== LANGS[lang]) throw new Error(`SHA-256 de ${lang}.traineddata não confere.`);
  mkdirSync(cache, { recursive: true });
  writeFileSync(file, data);
  return data;
}

const data = Object.fromEntries(
  await Promise.all(Object.keys(LANGS).map(async (l) => [l, await langData(l)])),
);
for (const out of TARGETS) {
  mkdirSync(join(out, 'core'), { recursive: true });
  mkdirSync(join(out, 'lang'), { recursive: true });
  const put = (from, to) => (force || !existsSync(to)) && copyFileSync(from, to);
  put(join(tessDir, 'dist', 'worker.min.js'), join(out, 'worker.min.js'));
  for (const core of CORES) put(join(coreDir, core), join(out, 'core', core));
  for (const [lang, buf] of Object.entries(data)) {
    const to = join(out, 'lang', `${lang}.traineddata`);
    if (force || !existsSync(to)) writeFileSync(to, buf);
  }
  console.log(`OCR pronto em ${out}`);
}
