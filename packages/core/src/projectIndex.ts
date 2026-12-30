import { BRUMARE_FIGURE_DIR, BRUMARE_LEGACY_DIR, findBrumareCitations } from './brumare';
import type { FileNode } from './types';

export interface ProjectFileText {
  path: string;
  content: string;
}

export interface LabelEntry {
  name: string;
  file: string;
}

export interface CiteEntry {
  key: string;
  type: string;
  title?: string;
  author?: string;
  year?: string;
  url?: string;
  doi?: string;
  file: string;
}

/** O que o autocompletar sabe do projeto: rótulos, referências, arquivos e comandos próprios. */
export interface ProjectIndex {
  labels: LabelEntry[];
  cites: CiteEntry[];
  /** Arquivos .tex (sem a extensão), para \input e \include. */
  texFiles: string[];
  /** Imagens e PDFs, para \includegraphics. */
  images: string[];
  bibFiles: string[];
  /** Comandos definidos pelo usuário (\newcommand), sem a barra. */
  commands: string[];
  /** Ambientes definidos pelo usuário (\newenvironment). */
  environments: string[];
  /** Nomes citados com \brumare{…} no projeto. */
  brumareCited: string[];
  /** Figuras já enviadas pelo BrUMaRe (arquivos em brumare/figure). */
  brumareFiles: string[];
  /** Endereços conhecidos: campos url/doi do .bib e \url/\href dos textos, para \href e \url. */
  urls: UrlEntry[];
}

export interface UrlEntry {
  url: string;
  /** Texto de apoio (título da referência ou arquivo de origem). */
  detail: string;
}

export const EMPTY_INDEX: ProjectIndex = {
  labels: [],
  cites: [],
  texFiles: [],
  images: [],
  bibFiles: [],
  commands: [],
  environments: [],
  urls: [],
  brumareCited: [],
  brumareFiles: [],
};

const IMAGE_EXT = /\.(png|jpe?g|pdf|svg|eps|gif)$/i;

function stripComments(text: string): string {
  return text.replace(/(^|[^\\])%.*$/gm, '$1');
}

function flatten(nodes: readonly FileNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.kind === 'dir') flatten(n.children ?? [], out);
    else out.push(n.path);
  }
  return out;
}

function field(body: string, name: string): string | undefined {
  const m = new RegExp(
    `\\b${name}\\s*=\\s*(?:\\{((?:[^{}]|\\{[^{}]*\\})*)\\}|"([^"]*)"|(\\w+))`,
    'i',
  ).exec(body);
  const value = m?.[1] ?? m?.[2] ?? m?.[3];
  return value?.replace(/\s+/g, ' ').trim();
}

export function parseBib(text: string, file: string): CiteEntry[] {
  const out: CiteEntry[] = [];
  const re = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g;
  const starts: { type: string; key: string; at: number; end: number }[] = [];
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const type = m[1]!.toLowerCase();
    if (['comment', 'string', 'preamble'].includes(type)) continue;
    starts.push({ type, key: m[2]!, at: m.index, end: re.lastIndex });
  }
  starts.forEach((s, i) => {
    const body = text.slice(s.end, starts[i + 1]?.at ?? text.length);
    out.push({
      key: s.key,
      type: s.type,
      title: field(body, 'title'),
      author: field(body, 'author'),
      year: field(body, 'year') ?? field(body, 'date')?.slice(0, 4),
      url: field(body, 'url'),
      doi: field(body, 'doi'),
      file,
    });
  });
  return out;
}

/** Varre os arquivos de texto do projeto e a árvore de arquivos. */
export function buildProjectIndex(
  files: readonly ProjectFileText[],
  tree: readonly FileNode[],
): ProjectIndex {
  const paths = flatten(tree);
  const labels: LabelEntry[] = [];
  const cites: CiteEntry[] = [];
  const commands = new Set<string>();
  const environments = new Set<string>();
  const urls = new Map<string, string>();
  const cited = new Set<string>();
  for (const f of files) {
    if (/\.bib$/i.test(f.path)) {
      const entries = parseBib(f.content, f.path);
      cites.push(...entries);
      for (const c of entries) {
        const detail = c.title ?? c.key;
        if (c.url) urls.set(c.url, detail);
        if (c.doi)
          urls.set(`https://doi.org/${c.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '')}`, detail);
      }
      continue;
    }
    if (!/\.(tex|sty|cls)$/i.test(f.path)) continue;
    const text = stripComments(f.content);
    for (const id of findBrumareCitations(f.content)) cited.add(id);
    for (const m of text.matchAll(/\\label\{([^}]+)\}/g))
      labels.push({ name: m[1]!, file: f.path });
    for (const m of text.matchAll(/\\(?:url|href)\{(https?:[^}\s]+)\}/g))
      if (!urls.has(m[1]!)) urls.set(m[1]!, f.path);
    for (const m of text.matchAll(/\\(?:re)?newenvironment\*?\s*\{([A-Za-z*]+)\}/g))
      environments.add(m[1]!);
    for (const m of text.matchAll(
      /\\(?:re)?newcommand\*?\s*\{?\\([A-Za-z]+)\}?|\\DeclareMathOperator\*?\s*\{\\([A-Za-z]+)\}|\\def\\([A-Za-z]+)/g,
    )) {
      commands.add(m[1] ?? m[2] ?? m[3]!);
    }
  }
  return {
    labels,
    cites,
    texFiles: paths.filter((p) => /\.tex$/i.test(p)).map((p) => p.replace(/\.tex$/i, '')),
    images: paths.filter((p) => IMAGE_EXT.test(p)),
    bibFiles: paths.filter((p) => /\.bib$/i.test(p)),
    commands: [...commands].sort(),
    environments: [...environments].sort(),
    urls: [...urls].map(([url, detail]) => ({ url, detail })),
    brumareCited: [...cited].sort(),
    brumareFiles: paths
      .filter(
        (p) => p.startsWith(`${BRUMARE_FIGURE_DIR}/`) || p.startsWith(`${BRUMARE_LEGACY_DIR}/`),
      )
      .map((p) => p.slice(p.lastIndexOf('/') + 1)),
  };
}
