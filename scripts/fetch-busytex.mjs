#!/usr/bin/env node
// Prepara o motor LaTeX da versão web (texlyre-busytex, TeX Live 2026 em WebAssembly):
//   1. baixa o pacote de assets da release fixada (verificado por SHA-256);
//   2. extrai para apps/web/public/busytex/ o que o navegador usa;
//   3. gera capivatex-index.json: em qual conjunto (basic ⊂ recommended ⊂ extra) está cada
//      .sty/.cls/.bst/.ldf — o app escolhe o menor conjunto que o projeto precisa;
//   4. monta o pacote complementar (extras/) com classes que não estão em nenhum conjunto
//      (abnTeX2, IEEEtran), baixadas do CTAN.
// Uso: node scripts/fetch-busytex.mjs [--force]
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import * as tar from 'tar';

const BUSYTEX_VERSION = '1.4.1';
const BUSYTEX_URL = `https://github.com/TeXlyre/texlyre-busytex/releases/download/assets-v${BUSYTEX_VERSION}/busytex-assets.tar.gz`;
const BUSYTEX_SHA256 = '4f63731fe4ec9238d877846074ab424350add6f6e956944def389e6752d2c78b';

/** Arquivos de um zip, achatados (só o nome), que passam no filtro. */
const flat = (keep) => (entries) =>
  Object.fromEntries(
    Object.entries(entries)
      .filter(([path]) => keep(path))
      .map(([path, data]) => [basename(path), data]),
  );

/**
 * Docstrip mínimo: copia as linhas de código dos blocos `%<*opt>`…`%</opt>` e das linhas
 * `%<opt>`, descartando comentários. Basta para .dtx simples (sem expressões nas guardas).
 */
export function docstrip(dtx, option) {
  const out = [];
  const stack = [];
  for (const line of dtx.split(/\r?\n/)) {
    const block = /^%<([*/])([^>]+)>/.exec(line);
    if (block) {
      if (!/^[\w-]+$/.test(block[2])) throw new Error(`Guarda não suportada: ${block[2]}`);
      if (block[1] === '*') stack.push(block[2]);
      else if (stack.pop() !== block[2]) throw new Error(`Guarda desbalanceada: ${block[2]}`);
      continue;
    }
    const single = /^%<([\w-]+)>(.*)$/.exec(line);
    if (single) {
      if (single[1] === option && stack.every((g) => g === option)) out.push(single[2]);
      continue;
    }
    if (line.startsWith('%')) continue;
    if (stack.length > 0 && stack.every((g) => g === option)) out.push(line);
  }
  return out.join('\n');
}

const LPPL_HEADER = (source) =>
  `%% Gerado pelo CapivaTeX a partir de ${source} (CTAN), com docstrip.\n` +
  '%% Distribuído sob a LaTeX Project Public License, versão 1.3 ou posterior:\n' +
  '%% http://www.latex-project.org/lppl.txt\n';

/** Pacotes que não estão em nenhum conjunto do BusyTeX, mas os modelos do CapivaTeX usam. */
const EXTRAS = [
  {
    group: 'abntex2',
    url: 'https://mirrors.ctan.org/install/macros/latex/contrib/abntex2.tds.zip',
    sha256: 'dc313d720419c113c4ea9a2057026c0248adcde4c4ebec5c73b1ae73f68de653',
    unpack: flat((p) => /^(tex\/latex|bibtex\/(bst|bib))\/abntex2\/[^/]+$/.test(p)),
  },
  {
    group: 'IEEEtran',
    url: 'https://mirrors.ctan.org/macros/latex/contrib/IEEEtran.zip',
    sha256: 'e0cd4f5afbd42c8076092280e72b3e0a5111efe501d35de9f715cfb8da313cb4',
    unpack: flat((p) => /^IEEEtran\/(IEEEtran\.cls|bibtex\/[^/]+\.bst|tools\/[^/]+\.sty)$/.test(p)),
  },
  {
    // mhchem: fórmulas químicas (\ce{}); não faz parte dos conjuntos do BusyTeX.
    group: 'mhchem',
    url: 'https://mirrors.ctan.org/macros/latex/contrib/mhchem.zip',
    sha256: '644fb91494a554a453296d714e09345019b3c6e71de9c2b51d7385167158ffe9',
    unpack: flat((p) => p === 'mhchem/mhchem.sty'),
  },
  {
    // chemgreek: dependência do mhchem.
    group: 'chemgreek',
    url: 'https://mirrors.ctan.org/macros/latex/contrib/chemgreek.zip',
    sha256: 'dc2a92b65e9bccec42d868f16245c01352101ea4f3d4365d8047b02733c42aa6',
    unpack: flat((p) => p === 'chemgreek/chemgreek.sty'),
  },
  {
    // babel-portuges: \usepackage[brazilian]{babel} com pdfLaTeX precisa do .ldf.
    group: 'babel-portuges',
    url: 'https://mirrors.ctan.org/macros/latex/contrib/babel-contrib/portuges.zip',
    sha256: 'a8823d3b1fd80b7dee7877ece49a87e104d37e616d0ab9b7092909a4f1444cde',
    unpack: (entries) => {
      const dtx = entries['portuges/portuges.dtx'];
      if (!dtx) throw new Error('portuges.dtx ausente no zip do CTAN');
      const code = LPPL_HEADER('portuges.dtx') + docstrip(new TextDecoder().decode(dtx), 'code');
      if (!code.includes('\\ProvidesLanguage')) throw new Error('docstrip de portuges.dtx falhou');
      const data = new TextEncoder().encode(code + '\n');
      return Object.fromEntries(
        ['portuges.ldf', 'portuguese.ldf', 'brazil.ldf', 'brazilian.ldf'].map((n) => [n, data]),
      );
    },
  },
];

const TIERS = ['basic', 'recommended', 'extra'];
/** Arquivos que o motor carrega em tempo de execução (as listas .txt servem só ao índice). */
const RUNTIME_FILE = /\.(js|wasm|data|cnf)$/;
const INDEXED_FILE = /\.(sty|cls|bst|ldf|tex|ini|def|cfg|fd|clo|bbx|cbx|lbx|dbx)$/;

const root = fileURLToPath(new URL('..', import.meta.url));
const cacheDir = join(root, 'node_modules', '.cache', 'capivatex');
/** O índice fica fixo; o motor vai para uma pasta por versão (cache do service worker sem mistura). */
const publicDir = join(root, 'apps', 'web', 'public', 'busytex');
const outDir = join(publicDir, BUSYTEX_VERSION);
const force = process.argv.includes('--force');

const ATTEMPTS = 5;

// mirrors.ctan.org sorteia um espelho a cada pedido e alguns caem: tenta de novo com espera crescente.
async function download(url, dest) {
  if (existsSync(dest)) return;
  for (let attempt = 1; ; attempt++) {
    console.log(`Baixando ${url}${attempt > 1 ? ` (tentativa ${attempt}/${ATTEMPTS})` : ''}`);
    try {
      const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(120_000) });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const tmp = `${dest}.part`;
      await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
      await rename(tmp, dest);
      return;
    } catch (err) {
      if (attempt >= ATTEMPTS)
        throw new Error(`Falha ao baixar ${url}: ${err.cause?.message ?? err.message}`);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

async function sha256(path) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

/** Extrai só os arquivos de tempo de execução e as listas usadas para o índice. */
async function extractBusytex(archive) {
  const staging = join(cacheDir, `busytex-${BUSYTEX_VERSION}`);
  if (!existsSync(join(staging, 'busytex', 'busytex.wasm'))) {
    console.log('Extraindo assets do BusyTeX…');
    await rm(staging, { recursive: true, force: true });
    mkdirSync(staging, { recursive: true });
    await tar.x({ file: archive, cwd: staging });
  }
  return join(staging, 'busytex');
}

/** Primeiro conjunto em que cada arquivo aparece (os conjuntos são cumulativos). */
async function buildIndex(staging) {
  const tierOf = {};
  for (const [i, tier] of TIERS.entries()) {
    const list = await readFile(join(staging, `texlive-${tier}.txt`), 'utf8');
    for (const line of list.split(/\r?\n/)) {
      const name = basename(line.trim());
      if (INDEXED_FILE.test(name) && !(name in tierOf)) tierOf[name] = i;
    }
  }
  return tierOf;
}

async function buildExtras() {
  const extrasDir = join(outDir, 'extras');
  mkdirSync(extrasDir, { recursive: true });
  const groups = {};
  for (const extra of EXTRAS) {
    const zipPath = join(cacheDir, basename(new URL(extra.url).pathname));
    await download(extra.url, zipPath);
    await verify(zipPath, extra.sha256, extra.url);
    const files = extra.unpack(unzipSync(readFileSync(zipPath)));
    const names = Object.keys(files);
    for (const name of names) await writeFile(join(extrasDir, name), files[name]);
    if (names.length === 0) throw new Error(`Nenhum arquivo extraído de ${extra.url}`);
    groups[extra.group] = names.sort();
    console.log(`Extras ${extra.group}: ${names.length} arquivos`);
  }
  return groups;
}

/** Confere o SHA-256 (também do arquivo já em cache); um arquivo divergente é apagado. */
async function verify(path, expected, url) {
  const digest = await sha256(path);
  if (digest === expected) return;
  await rm(path);
  throw new Error(
    `SHA-256 inesperado para ${url}: ${digest}. Se o CTAN publicou uma versão nova, ` +
      'confira o conteúdo e atualize o hash em scripts/fetch-busytex.mjs.',
  );
}

async function main() {
  mkdirSync(cacheDir, { recursive: true });
  const marker = join(publicDir, 'capivatex-index.json');
  if (existsSync(marker) && !force) {
    console.log('Assets do BusyTeX já preparados (use --force para refazer).');
    return;
  }
  const archive = join(cacheDir, `busytex-assets-v${BUSYTEX_VERSION}.tar.gz`);
  await download(BUSYTEX_URL, archive);
  const digest = await sha256(archive);
  if (digest !== BUSYTEX_SHA256) {
    await rm(archive);
    throw new Error(`SHA-256 inesperado para ${BUSYTEX_URL}: ${digest}`);
  }
  const staging = await extractBusytex(archive);

  await rm(publicDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const name of await readdir(staging)) {
    if (!RUNTIME_FILE.test(name)) continue;
    // Mover (e não copiar) evita duplicar ~700 MB; o staging é apagado no fim.
    await rename(join(staging, name), join(outDir, name));
  }
  const tiers = await buildIndex(staging);
  const extras = await buildExtras();
  const sizes = {};
  for (const tier of TIERS) sizes[tier] = (await stat(join(outDir, `texlive-${tier}.data`))).size;
  sizes.engine = (await stat(join(outDir, 'busytex.wasm'))).size;
  await writeFile(
    marker,
    JSON.stringify({ version: BUSYTEX_VERSION, tiers: TIERS, sizes, files: tiers, extras }),
  );
  // Os arquivos grandes foram movidos: a próxima extração precisa começar do zero.
  await rm(staging, { recursive: true, force: true });
  console.log(`Pronto: ${outDir}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
