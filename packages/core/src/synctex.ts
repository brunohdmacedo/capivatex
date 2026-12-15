import { gunzipSync, strFromU8 } from 'fflate';

/**
 * Parser de SyncTeX (formato 1) e buscas direta (código → PDF) e inversa (PDF → código).
 * Coordenadas devolvidas em pontos PDF (bp), origem no canto superior esquerdo da página.
 */

/** Pontos de escala TeX (sp) por ponto PDF (bp): 65536 × 72,27 / 72. */
const SP_PER_BP = 65781.76;

export type SynctexKind =
  'vbox' | 'hbox' | 'void-vbox' | 'void-hbox' | 'kern' | 'glue' | 'math' | 'current';

export interface SynctexRecord {
  kind: SynctexKind;
  page: number;
  tag: number;
  line: number;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
}

export interface Synctex {
  inputs: Map<number, string>;
  records: SynctexRecord[];
}

export interface PdfRect {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SourceLocation {
  file: string;
  line: number;
}

const KIND: Record<string, SynctexKind> = {
  '[': 'vbox',
  '(': 'hbox',
  v: 'void-vbox',
  h: 'void-hbox',
  k: 'kern',
  g: 'glue',
  $: 'math',
  x: 'current',
};

// "(1,42:7750942,31885259:23592960,494349,139535" (a coluna opcional "1,42,3" é aceita)
const RECORD =
  /^([[(vhkg$x])(\d+),(\d+)(?:,-?\d+)?:(-?\d+),(-?\d+)(?::(-?\d+)(?:,(-?\d+),(-?\d+))?)?/;

export function parseSynctex(text: string): Synctex {
  const inputs = new Map<number, string>();
  const records: SynctexRecord[] = [];
  let unit = 1;
  let mag = 1000;
  let xOffset = 0;
  let yOffset = 0;
  let page = 0;
  let inContent = false;

  for (const line of text.split(/\r?\n/)) {
    if (!inContent) {
      const input = /^Input:(\d+):(.*)$/.exec(line);
      if (input) {
        if (input[2]) inputs.set(Number(input[1]), input[2]);
      } else if (line.startsWith('Unit:')) unit = Number(line.slice(5)) || 1;
      else if (line.startsWith('Magnification:')) mag = Number(line.slice(14)) || 1000;
      else if (line.startsWith('X Offset:')) xOffset = Number(line.slice(9)) || 0;
      else if (line.startsWith('Y Offset:')) yOffset = Number(line.slice(9)) || 0;
      else if (line === 'Content:') inContent = true;
      continue;
    }
    // Arquivos incluídos depois do início do conteúdo também declaram Input.
    const lateInput = /^Input:(\d+):(.+)$/.exec(line);
    if (lateInput) {
      inputs.set(Number(lateInput[1]), lateInput[2]);
      continue;
    }
    if (line.startsWith('{')) {
      page = Number(line.slice(1));
      continue;
    }
    if (line.startsWith('Postamble:')) break;
    const m = RECORD.exec(line);
    if (!m || page === 0) continue;
    const scale = (unit * mag) / 1000 / SP_PER_BP;
    const n = (v: string | undefined) => (v === undefined ? 0 : Number(v) * scale);
    records.push({
      kind: KIND[m[1]],
      page,
      tag: Number(m[2]),
      line: Number(m[3]),
      x: n(m[4]) + xOffset,
      y: n(m[5]) + yOffset,
      width: n(m[6]),
      height: n(m[7]),
      depth: n(m[8]),
    });
  }
  return { inputs, records };
}

export function parseSynctexGz(bytes: Uint8Array): Synctex {
  return parseSynctex(strFromU8(gunzipSync(bytes)));
}

function normalize(path: string): string {
  return path
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/\.\//g, '/');
}

/**
 * Converte o caminho de um Input em caminho relativo ao projeto, ou null se for externo.
 * Aceita caminhos absolutos dentro da raiz e relativos ("./main.tex").
 */
export function inputToProjectPath(input: string, projectRoot: string): string | null {
  const file = normalize(input);
  const root = normalize(projectRoot).replace(/\/$/, '');
  const isAbsolute = /^(?:[A-Za-z]:)?\//.test(file);
  if (!isAbsolute) return file;
  const lowerFile = file.toLowerCase();
  const lowerRoot = root.toLowerCase();
  // Windows não diferencia maiúsculas; comparar em minúsculas também é seguro nos demais casos práticos.
  if (lowerFile.startsWith(`${lowerRoot}/`)) return file.slice(root.length + 1);
  return null;
}

function tagsFor(st: Synctex, file: string, projectRoot: string): Set<number> {
  const tags = new Set<number>();
  for (const [tag, input] of st.inputs) {
    if (inputToProjectPath(input, projectRoot) === normalize(file)) tags.add(tag);
  }
  return tags;
}

const isBox = (r: SynctexRecord) => r.kind === 'hbox' || r.kind === 'void-hbox';

/** Altura padrão (pt) quando a linha só tem registros sem dimensões. */
const DEFAULT_LINE_HEIGHT = 10;
/** Limite de linhas visuais destacadas para uma única linha do código. */
const MAX_HIGHLIGHT_LINES = 8;

/**
 * Busca direta: um retângulo por linha visual (linha de base) que contém material da linha
 * do código. As caixas da linha inteira costumam levar o número da linha onde o parágrafo
 * termina, então a extensão horizontal vem da caixa que envolve os registros dessa linha.
 */
export function forwardSearch(
  st: Synctex,
  projectRoot: string,
  file: string,
  line: number,
): PdfRect[] {
  const tags = tagsFor(st, file, projectRoot);
  if (tags.size === 0) return [];
  const inFile = st.records.filter((r) => tags.has(r.tag));
  // Linha exata; senão a próxima linha com conteúdo (ex.: cursor numa linha em branco).
  const lines = [...new Set(inFile.map((r) => r.line))].sort((a, b) => a - b);
  const target = lines.find((l) => l >= line) ?? lines[lines.length - 1];
  if (target === undefined) return [];
  const hits = inFile.filter((r) => r.line === target && r.kind !== 'vbox');
  if (hits.length === 0) return [];
  const page = Math.min(...hits.map((r) => r.page));
  const onPage = st.records.filter((r) => r.page === page);

  const baselines = new Map<number, SynctexRecord[]>();
  for (const r of hits.filter((h) => h.page === page)) {
    const key = Math.round(r.y * 2) / 2;
    baselines.set(key, [...(baselines.get(key) ?? []), r]);
  }
  return [...baselines.entries()]
    .sort(([a], [b]) => a - b)
    .slice(0, MAX_HIGHLIGHT_LINES)
    .map(([y, recs]) => {
      const left = Math.min(...recs.map((r) => r.x));
      // Só caixas têm largura real; em kerns o campo é o tamanho do espaçamento.
      const right = Math.max(...recs.map((r) => r.x + (isBox(r) ? r.width : 0)));
      // A menor caixa horizontal na mesma linha de base que cobre os registros.
      const enclosing = onPage
        .filter((b) => isBox(b) && b.width > 0 && Math.abs(b.y - y) < 0.5)
        .filter((b) => b.x <= left + 0.5 && b.x + b.width >= right - 0.5)
        .sort((a, b) => a.width - b.width)
        .find((b) => b.width > right - left + 1);
      const tallest = recs.reduce((m, r) => Math.max(m, r.height), 0);
      const height = enclosing?.height || tallest || DEFAULT_LINE_HEIGHT;
      const depth = enclosing?.depth ?? Math.max(0, ...recs.map((r) => r.depth));
      const x = enclosing ? Math.min(enclosing.x, left) : left;
      const width = enclosing ? enclosing.x + enclosing.width - x : Math.max(right - left, 1);
      return { page, x, y: y - height, width, height: height + depth };
    });
}

/** Busca inversa: posição no PDF (bp, origem no topo) → arquivo e linha do projeto. */
export function inverseSearch(
  st: Synctex,
  projectRoot: string,
  page: number,
  x: number,
  y: number,
): SourceLocation | null {
  const onPage = st.records.filter((r) => r.page === page && r.line > 0);
  const inProject = onPage.filter((r) => {
    const input = st.inputs.get(r.tag);
    return input !== undefined && inputToProjectPath(input, projectRoot) !== null;
  });
  if (inProject.length === 0) return null;

  const containing = inProject.filter(
    (r) => isBox(r) && x >= r.x && x <= r.x + r.width && y >= r.y - r.height && y <= r.y + r.depth,
  );
  let best: SynctexRecord;
  if (containing.length > 0) {
    // A caixa mais interna (menor área) é a mais específica.
    best = containing.reduce((a, b) =>
      b.width * (b.height + b.depth) < a.width * (a.height + a.depth) ? b : a,
    );
    // Dentro da caixa, glifos/espaços na mesma linha de base guardam a linha onde o texto foi
    // digitado; a caixa em si costuma levar a linha do fim do parágrafo (a linha em branco).
    const sameBaseline = inProject.filter(
      (r) => !isBox(r) && r.kind !== 'vbox' && Math.abs(r.y - best.y) < 0.5 && r.tag === best.tag,
    );
    if (sameBaseline.length > 0) {
      best = sameBaseline.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
    }
  } else {
    const dist = (r: SynctexRecord) => Math.hypot(r.x - x, r.y - y);
    best = inProject.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  }
  const file = inputToProjectPath(st.inputs.get(best.tag)!, projectRoot)!;
  return { file, line: best.line };
}
