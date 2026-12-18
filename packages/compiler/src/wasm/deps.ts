/**
 * Análise de dependências para o motor WebAssembly (BusyTeX): decide qual conjunto do
 * TeX Live baixar (basic ⊂ recommended ⊂ extra) e quais arquivos complementares incluir.
 * Funções puras: testáveis sem navegador.
 */

/** Conjuntos de pacotes, do menor para o maior; cada um contém os anteriores. */
export const TIERS = ['basic', 'recommended', 'extra'] as const;
export type Tier = (typeof TIERS)[number];

/** Conteúdo de capivatex-index.json, gerado por scripts/fetch-busytex.mjs. */
export interface BusyTexIndex {
  version: string;
  tiers: Tier[];
  /** Tamanho em bytes de cada conjunto e do motor (`engine`). */
  sizes: Record<string, number>;
  /** Arquivo (ex.: "tikz.sty") → índice do primeiro conjunto que o contém. */
  files: Record<string, number>;
  /** Pacotes complementares fora dos conjuntos (ex.: abntex2) → seus arquivos. */
  extras: Record<string, string[]>;
}

const stripComments = (source: string): string =>
  source
    .split('\n')
    .map((line) => line.replace(/(^|[^\\])%.*$/, '$1'))
    .join('\n');

const list = (arg: string): string[] =>
  arg
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/** Comando → como transformar cada argumento em nome de arquivo. */
const RULES: [RegExp, (name: string) => string][] = [
  [/\\documentclass\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g, (n) => `${n}.cls`],
  [/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g, (n) => `${n}.sty`],
  [/\\usetheme\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g, (n) => `beamertheme${n}.sty`],
  [/\\usecolortheme\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g, (n) => `beamercolortheme${n}.sty`],
  [/\\usefonttheme\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g, (n) => `beamerfonttheme${n}.sty`],
  [/\\useinnertheme\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g, (n) => `beamerinnertheme${n}.sty`],
  [/\\useoutertheme\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g, (n) => `beameroutertheme${n}.sty`],
  [/\\bibliographystyle\s*\{([^}]+)\}/g, (n) => `${n}.bst`],
  [/\\usetikzlibrary\s*\{([^}]+)\}/g, (n) => `tikzlibrary${n}.code.tex`],
];

/** Idiomas do babel: opções do pacote e opções globais da classe (`main=x` vira `x`). */
const BABEL_PATTERNS = [
  /\\usepackage\s*\[([^\]]*)\]\s*\{[^}]*\bbabel\b[^}]*\}/g,
  /\\documentclass\s*\[([^\]]*)\]/g,
];

function babelLanguages(source: string): string[] {
  return BABEL_PATTERNS.flatMap((pattern) =>
    [...source.matchAll(pattern)].flatMap((m) =>
      list(m[1] ?? '').map((opt) => opt.replace(/^main\s*=\s*/, '')),
    ),
  ).filter((opt) => /^[A-Za-z-]+$/.test(opt));
}

/** Arquivos de que os fontes dependem diretamente (classes, pacotes, temas, estilos .bst). */
export function requiredFiles(sources: string[]): Set<string> {
  const names = new Set<string>();
  for (const source of sources.map(stripComments)) {
    // Nomes que não existem (ex.: "12pt.ldf") são ignorados por chooseTier/extrasFor.
    for (const lang of babelLanguages(source)) names.add(`${lang}.ldf`);
    for (const [pattern, toFile] of RULES) {
      for (const match of source.matchAll(pattern)) {
        for (const name of list(match[1] ?? '')) names.add(toFile(name));
      }
    }
  }
  return names;
}

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** Menor conjunto que contém tudo o que o projeto pede (ignorando arquivos do próprio projeto). */
export function chooseTier(
  required: Iterable<string>,
  index: BusyTexIndex,
  projectFiles: string[],
): Tier {
  const local = new Set(projectFiles.map(baseName));
  let tier = 0;
  for (const name of required) {
    if (local.has(name)) continue;
    const found = index.files[name];
    if (found !== undefined) tier = Math.max(tier, found);
  }
  return TIERS[tier] ?? 'basic';
}

/** Grupos complementares (ex.: abntex2) necessários: algum arquivo pedido pertence a eles. */
export function extrasFor(
  required: Iterable<string>,
  index: BusyTexIndex,
  projectFiles: string[],
): string[] {
  const local = new Set(projectFiles.map(baseName));
  const wanted = [...required].filter((name) => !local.has(name));
  return Object.entries(index.extras)
    .filter(([, files]) => wanted.some((name) => files.includes(name)))
    .map(([group]) => group);
}

/** Arquivos que o TeX não encontrou, extraídos do log. */
export function missingFiles(log: string): string[] {
  const found = new Set<string>();
  const patterns = [
    /File [`'"]([^`'"\s]+)['"]? not found/g,
    /I can't find file [`'"]([^`'"\s]+)['"]/g,
    /I couldn't open (?:style )?file ([^\s]+)/g,
  ];
  for (const pattern of patterns) for (const m of log.matchAll(pattern)) found.add(baseName(m[1]!));
  return [...found];
}

/**
 * Conjunto maior que resolve algum arquivo faltante, ou null se nenhum resolve (o arquivo não
 * existe em nenhum conjunto: o erro é do documento, não do conjunto escolhido).
 */
export function upgradeFor(missing: string[], index: BusyTexIndex, current: Tier): Tier | null {
  const currentIdx = TIERS.indexOf(current);
  let best = -1;
  for (const name of missing) {
    for (const candidate of [name, `${name}.sty`, `${name}.tex`]) {
      const found = index.files[candidate];
      if (found !== undefined && found > currentIdx) best = Math.max(best, found);
    }
  }
  return best < 0 ? null : TIERS[best]!;
}
