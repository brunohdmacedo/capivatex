import { compileExpr, continuousSegments } from './expr';
import type { Anchor, Arrow, LineStyle, Pt, Shape, ShapeData } from './model';
import { pieceById } from './pieces';

export const MARK = '% cvx:';
const SAMPLES = 100;

export const fmt = (v: number): string => {
  const r = Math.round(v * 1000) / 1000;
  return String(Object.is(r, -0) ? 0 : r);
};
const pt = (p: Pt): string => `(${fmt(p.x)},${fmt(p.y)})`;
const opts = (list: (string | false | undefined)[]): string => {
  const items = list.filter(Boolean);
  return items.length ? `[${items.join(',')}]` : '';
};
const color = (c: string): string | false => c !== 'black' && c;
const ARROW: Record<Arrow, string | false> = { none: false, end: '->', start: '<-', both: '<->' };
const STYLE: Record<LineStyle, string | false> = {
  solid: false,
  dashed: 'dashed',
  dotted: 'dotted',
  wavy: 'decorate,decoration={snake,amplitude=1.5pt,segment length=6pt}',
  coil: 'decorate,decoration={coil,aspect=0.5,segment length=5pt,amplitude=3pt}',
};
const ANCHOR: Record<Anchor, string | false> = {
  center: false,
  above: 'above',
  below: 'below',
  left: 'left',
  right: 'right',
};
const fillOpt = (on: boolean, c: string): string | false => on && `fill=${c}!20`;

/** Expande uma peça nas suas formas simples (posição, escala e rotação aplicadas). */
export function expandPiece(s: Extract<ShapeData, { kind: 'piece' }>): ShapeData[] {
  const def = pieceById(s.piece);
  if (!def) return [];
  const rad = (s.rot * Math.PI) / 180;
  const [cos, sin] = [Math.cos(rad), Math.sin(rad)];
  const move = (p: Pt): Pt => ({
    x: s.at.x + s.scale * (p.x * cos - p.y * sin),
    y: s.at.y + s.scale * (p.x * sin + p.y * cos),
  });
  return def.build().map((d): ShapeData => {
    switch (d.kind) {
      case 'line':
        return { ...d, from: move(d.from), to: move(d.to) };
      case 'polyline':
        return { ...d, pts: d.pts.map(move) };
      case 'circle':
        return { ...d, c: move(d.c), r: d.r * s.scale };
      case 'arc':
        return { ...d, c: move(d.c), r: d.r * s.scale, a0: d.a0 + s.rot, a1: d.a1 + s.rot };
      case 'text':
        return { ...d, at: move(d.at) };
      default:
        return d;
    }
  });
}

function plotLines(s: Extract<ShapeData, { kind: 'plot' }>): string[] {
  const c = s.color;
  const out: string[] = [];
  if (s.mode === 'cartesian') {
    const f = compileExpr(s.expr, ['x']);
    const pgf = f.pgf();
    const segs = continuousSegments((x) => f.eval({ x }), s.from, s.to);
    if (s.area === 'axis') {
      for (const [a, b] of segs)
        out.push(
          `\\fill[${c}!25,domain=${fmt(a)}:${fmt(b)},variable=\\x,samples=${SAMPLES},smooth] (${fmt(a)},0) -- plot ({\\x},{${pgf}}) -- (${fmt(b)},0) -- cycle;`,
        );
    } else if (s.area === 'between' && s.other.trim()) {
      const g = compileExpr(s.other, ['x']).pgf();
      out.push(
        `\\fill[${c}!25,variable=\\x,samples=${SAMPLES},smooth] plot[domain=${fmt(s.from)}:${fmt(s.to)}] ({\\x},{${pgf}}) -- plot[domain=${fmt(s.to)}:${fmt(s.from)}] ({\\x},{${g}}) -- cycle;`,
      );
    }
    const draw = (e: string): void => {
      for (const [a, b] of segs)
        out.push(
          `\\draw${opts([color(c), `domain=${fmt(a)}:${fmt(b)}`, 'smooth', `samples=${SAMPLES}`, 'variable=\\x'])} plot ({\\x},{${e}});`,
        );
    };
    draw(pgf);
    if (s.area === 'between' && s.other.trim()) draw(compileExpr(s.other, ['x']).pgf());
  } else if (s.mode === 'param') {
    const x = compileExpr(s.expr, ['t']).pgf();
    const y = compileExpr(s.expr2, ['t']).pgf();
    out.push(
      `\\draw${opts([color(c), `domain=${fmt(s.from)}:${fmt(s.to)}`, 'smooth', `samples=${SAMPLES}`, 'variable=\\t'])} plot ({${x}},{${y}});`,
    );
  } else {
    const r = compileExpr(s.expr, ['t']).pgf();
    out.push(
      `\\draw${opts([color(c), `domain=${fmt(s.from)}:${fmt(s.to)}`, 'smooth', `samples=${SAMPLES * 2}`, 'variable=\\t'])} plot ({(${r})*cos(\\t r)},{(${r})*sin(\\t r)});`,
    );
  }
  return out;
}

/** Vetores do campo, já calculados: (início, fim) de cada seta. */
export function fieldVectors(s: Extract<ShapeData, { kind: 'field' }>): [Pt, Pt][] {
  const fx = compileExpr(s.fx, ['x', 'y']);
  const fy = compileExpr(s.fy, ['x', 'y']);
  const step = s.step > 0 ? s.step : 1;
  const out: [Pt, Pt][] = [];
  for (let x = s.xmin; x <= s.xmax + 1e-9; x += step)
    for (let y = s.ymin; y <= s.ymax + 1e-9; y += step) {
      const vx = fx.eval({ x, y });
      const vy = fy.eval({ x, y });
      const len = Math.hypot(vx, vy);
      if (!Number.isFinite(len) || len < 1e-9) continue;
      const k = (step * 0.8) / len;
      out.push([
        { x, y },
        { x: x + vx * k, y: y + vy * k },
      ]);
    }
  return out;
}

function axesLines(s: Extract<ShapeData, { kind: 'axes' }>): string[] {
  const out: string[] = [];
  if (s.grid)
    out.push(
      `\\draw[very thin,gray!40] (${fmt(s.xmin)},${fmt(s.ymin)}) grid (${fmt(s.xmax)},${fmt(s.ymax)});`,
    );
  out.push(`\\draw[->] (${fmt(s.xmin)},0) -- (${fmt(s.xmax)},0) node[right] {$x$};`);
  out.push(`\\draw[->] (0,${fmt(s.ymin)}) -- (0,${fmt(s.ymax)}) node[above] {$y$};`);
  if (s.ticks) {
    const xs = ints(s.xmin, s.xmax);
    const ys = ints(s.ymin, s.ymax);
    if (xs.length)
      out.push(
        `\\foreach \\i in {${xs.join(',')}} \\draw (\\i,0.06) -- (\\i,-0.06) node[below] {\\small $\\i$};`,
      );
    if (ys.length)
      out.push(
        `\\foreach \\i in {${ys.join(',')}} \\draw (0.06,\\i) -- (-0.06,\\i) node[left] {\\small $\\i$};`,
      );
  }
  return out;
}
const ints = (a: number, b: number): number[] =>
  Array.from(
    { length: Math.max(0, Math.floor(b) - Math.ceil(a) + 1) },
    (_, i) => Math.ceil(a) + i,
  ).filter((n) => n !== 0);

/** Linhas de código de uma forma, SEM o comentário de volta. */
export function bodyLines(s: ShapeData): string[] {
  switch (s.kind) {
    case 'point':
      return [
        `\\fill${opts([color('black')])} ${pt(s.at)} circle (1.5pt)${s.label ? ` node[above right] {${s.label}}` : ''};`,
      ];
    case 'line':
      return [
        `\\draw${opts([ARROW[s.arrow], STYLE[s.style], color(s.color)])} ${pt(s.from)} -- ${pt(s.to)};`,
      ];
    case 'polyline':
      return [
        `\\draw${opts([fillOpt(s.fill, s.color), color(s.color)])} ${s.pts.map(pt).join(' -- ')}${s.closed ? ' -- cycle' : ''};`,
      ];
    case 'circle':
      return [
        `\\draw${opts([fillOpt(s.fill, s.color), color(s.color)])} ${pt(s.c)} circle (${fmt(s.r)});`,
      ];
    case 'arc': {
      const a = (s.a0 * Math.PI) / 180;
      const start = { x: s.c.x + s.r * Math.cos(a), y: s.c.y + s.r * Math.sin(a) };
      return [
        `\\draw${opts([color(s.color)])} ${pt(start)} arc (${fmt(s.a0)}:${fmt(s.a1)}:${fmt(s.r)});`,
      ];
    }
    case 'curve':
      return [
        `\\draw${opts([color(s.color)])} ${pt(s.p0)} .. controls ${pt(s.c1)} and ${pt(s.c2)} .. ${pt(s.p3)};`,
      ];
    case 'text':
      return [`\\node${opts([ANCHOR[s.anchor]])} at ${pt(s.at)} {${s.text}};`];
    case 'angle': {
      const mid = ((s.a0 + s.a1) / 2) * (Math.PI / 180);
      const lr = s.r * 1.45;
      const lines = [
        `\\draw ${pt({ x: s.v.x + s.r * Math.cos((s.a0 * Math.PI) / 180), y: s.v.y + s.r * Math.sin((s.a0 * Math.PI) / 180) })} arc (${fmt(s.a0)}:${fmt(s.a1)}:${fmt(s.r)});`,
      ];
      if (s.label)
        lines.push(
          `\\node at ${pt({ x: s.v.x + lr * Math.cos(mid), y: s.v.y + lr * Math.sin(mid) })} {\\small ${s.label}};`,
        );
      return lines;
    }
    case 'axes':
      return axesLines(s);
    case 'plot':
      return plotLines(s);
    case 'field':
      return fieldVectors(s).map(
        ([a, b]) => `\\draw[->${s.color !== 'black' ? `,${s.color}` : ''}] ${pt(a)} -- ${pt(b)};`,
      );
    case 'piece':
      return expandPiece(s).flatMap(bodyLines);
    case 'raw':
      return s.code.split('\n');
  }
}

/** Formas que voltam por comentário (não dá para reconhecê-las só pelo código). */
const MARKED = new Set(['angle', 'axes', 'plot', 'field', 'piece']);
export const needsMark = (s: ShapeData): boolean =>
  MARKED.has(s.kind) || (s.kind === 'line' && (s.style === 'wavy' || s.style === 'coil'));

export const stripId = (s: Shape): ShapeData => {
  const { id: _id, ...rest } = s;
  return rest as ShapeData;
};

/** Código de uma forma, com o comentário que a restaura ao reabrir. */
export function shapeLines(s: ShapeData): string[] {
  if (s.kind === 'raw') return bodyLines(s);
  let body: string[];
  try {
    body = bodyLines(s);
  } catch {
    return [`% (forma "${s.kind}" com erro: corrija a expressão)`];
  }
  if (!needsMark(s)) return body;
  const json = JSON.stringify(s);
  if (body.length === 1) return [`${body[0]} ${MARK}${json}`];
  return [`${MARK}begin ${json}`, ...body, `${MARK}end`];
}

export interface FigureOptions {
  scale: number;
}

/** Código completo do ambiente tikzpicture. */
export function generate(shapes: readonly Shape[], options: FigureOptions = { scale: 1 }): string {
  const head = `\\begin{tikzpicture}${options.scale !== 1 ? `[scale=${fmt(options.scale)}]` : ''}`;
  const body = shapes.flatMap((s) => shapeLines(stripId(s)).map((l) => `  ${l}`));
  return [head, ...body, '\\end{tikzpicture}'].join('\n');
}

/** Pacotes e bibliotecas que o código gerado precisa. */
export function preambleFor(shapes: readonly Shape[]): string[] {
  const libs = new Set<string>();
  const visit = (s: ShapeData): void => {
    if (s.kind === 'line' && (s.style === 'wavy' || s.style === 'coil'))
      libs.add('decorations.pathmorphing');
    if (s.kind === 'piece') expandPiece(s).forEach(visit);
  };
  shapes.forEach((s) => visit(stripId(s)));
  const out = ['\\usepackage{tikz}'];
  if (libs.size) out.push(`\\usetikzlibrary{${[...libs].join(',')}}`);
  return out;
}

/** Valida as expressões da forma; devolve a mensagem de erro ou null. */
export function shapeError(s: ShapeData): string | null {
  try {
    if (s.kind === 'plot') {
      const vars = s.mode === 'cartesian' ? ['x'] : ['t'];
      compileExpr(s.expr, vars);
      if (s.mode === 'param') compileExpr(s.expr2, vars);
      if (s.area === 'between' && s.other.trim()) compileExpr(s.other, ['x']);
      if (!(s.to > s.from)) return 'O fim do intervalo deve ser maior que o início';
    }
    if (s.kind === 'field') {
      compileExpr(s.fx, ['x', 'y']);
      compileExpr(s.fy, ['x', 'y']);
    }
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Linhas de preâmbulo que o documento ainda não tem (reconhece `\usepackage{a,tikz}`). */
export function missingPreamble(doc: string, preamble: readonly string[]): string[] {
  return preamble.filter((line) => {
    if (doc.includes(line)) return false;
    const pkg = /^\\usepackage\{(\w+)\}$/.exec(line)?.[1];
    if (pkg && new RegExp(String.raw`\\usepackage(\[[^\]]*\])?\{[^}]*\b${pkg}\b`).test(doc))
      return false;
    const libs = /^\\usetikzlibrary\{([^}]*)\}$/.exec(line)?.[1]?.split(',');
    if (libs) {
      const have = [...doc.matchAll(/\\usetikzlibrary\{([^}]*)\}/g)].flatMap((m) =>
        (m[1] ?? '').split(',').map((x) => x.trim()),
      );
      return libs.some((l) => !have.includes(l.trim()));
    }
    return true;
  });
}

/**
 * Onde colocar a figura: no cursor, mas nunca antes de `\begin{document}` (nem depois do
 * `\end{document}`). Cursor no preâmbulo → logo depois do título (`\maketitle`) ou do `\begin{document}`.
 */
export function insertionPoint(doc: string, cursor: number): number {
  const begin = doc.indexOf('\\begin{document}');
  const end = doc.lastIndexOf('\\end{document}');
  let pos = Math.min(Math.max(cursor, 0), doc.length);
  if (begin >= 0 && pos <= begin + '\\begin{document}'.length) {
    const title = doc.indexOf('\\maketitle', begin);
    const from = title >= 0 && (end < 0 || title < end) ? title : begin;
    const nl = doc.indexOf('\n', from);
    pos = nl >= 0 ? nl + 1 : doc.length;
  }
  if (end >= 0 && pos > end) pos = end;
  return pos;
}
