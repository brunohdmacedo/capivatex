// Formas → desenho na tela: caminhos amostrados (pontos) e textos. Sem DOM.
import { compileExpr, continuousSegments } from './expr';
import { expandPiece, fieldVectors } from './generate';
import type { Anchor, Pt, ShapeData } from './model';

export interface PreviewPath {
  type: 'path';
  pts: Pt[];
  closed: boolean;
  fill: boolean;
  dash: 'none' | 'dashed' | 'dotted';
  arrowEnd: boolean;
  arrowStart: boolean;
  color: string;
  /** Traço fino (grade). */
  thin?: boolean;
}
export interface PreviewText {
  type: 'text';
  at: Pt;
  text: string;
  anchor: Anchor;
  color: string;
}
export type PreviewItem = PreviewPath | PreviewText;

const path = (pts: Pt[], extra: Partial<PreviewPath> = {}): PreviewPath => ({
  type: 'path',
  pts,
  closed: false,
  fill: false,
  dash: 'none',
  arrowEnd: false,
  arrowStart: false,
  color: 'black',
  ...extra,
});

const polar = (c: Pt, r: number, deg: number): Pt => ({
  x: c.x + r * Math.cos((deg * Math.PI) / 180),
  y: c.y + r * Math.sin((deg * Math.PI) / 180),
});

function arcPoints(c: Pt, r: number, a0: number, a1: number): Pt[] {
  const sweep = a1 - a0;
  const n = Math.max(6, Math.ceil(Math.abs(sweep) / 6));
  return Array.from({ length: n + 1 }, (_, i) => polar(c, r, a0 + (sweep * i) / n));
}

/** Linha reta, ondulada (fóton) ou em mola (glúon). */
function styledLine(a: Pt, b: Pt, style: 'wavy' | 'coil'): Pt[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 1e-6) return [a, b];
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const wave = style === 'wavy' ? 0.2 : 0.17;
  const n = Math.max(24, Math.ceil((len / wave) * 14));
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * len;
    const ph = (2 * Math.PI * s) / wave;
    const along = style === 'coil' ? s - 0.12 * Math.sin(ph) : s;
    const side = style === 'coil' ? 0.1 * (1 - Math.cos(ph)) : 0.06 * Math.sin(ph);
    pts.push({ x: a.x + ux * along - uy * side, y: a.y + uy * along + ux * side });
  }
  return pts;
}

function curvePoints(p0: Pt, c1: Pt, c2: Pt, p3: Pt): Pt[] {
  return Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    const u = 1 - t;
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return {
      x: w[0]! * p0.x + w[1]! * c1.x + w[2]! * c2.x + w[3]! * p3.x,
      y: w[0]! * p0.y + w[1]! * c1.y + w[2]! * c2.y + w[3]! * p3.y,
    };
  });
}

const sample = (f: (x: number) => number, a: number, b: number, n = 120): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const x = a + ((b - a) * i) / n;
    return { x, y: f(x) };
  });

function plotItems(s: Extract<ShapeData, { kind: 'plot' }>): PreviewItem[] {
  const out: PreviewItem[] = [];
  if (s.mode === 'cartesian') {
    const f = compileExpr(s.expr, ['x']);
    const fn = (x: number): number => f.eval({ x });
    const segs = continuousSegments(fn, s.from, s.to);
    const g = s.area === 'between' && s.other.trim() ? compileExpr(s.other, ['x']) : null;
    for (const [a, b] of segs) {
      if (s.area === 'axis') {
        const top = sample(fn, a, b);
        out.push(
          path([{ x: a, y: 0 }, ...top, { x: b, y: 0 }], {
            closed: true,
            fill: true,
            color: s.color,
          }),
        );
      }
      out.push(path(sample(fn, a, b), { color: s.color }));
    }
    if (g) {
      const gf = (x: number): number => g.eval({ x });
      out.push(
        path([...sample(fn, s.from, s.to), ...sample(gf, s.from, s.to).reverse()], {
          closed: true,
          fill: true,
          color: s.color,
        }),
        path(sample(gf, s.from, s.to), { color: s.color }),
      );
    }
  } else if (s.mode === 'param') {
    const fx = compileExpr(s.expr, ['t']);
    const fy = compileExpr(s.expr2, ['t']);
    const pts = sample((t) => t, s.from, s.to, 240).map(({ x: t }) => ({
      x: fx.eval({ t }),
      y: fy.eval({ t }),
    }));
    out.push(
      path(
        pts.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)),
        { color: s.color },
      ),
    );
  } else {
    const fr = compileExpr(s.expr, ['t']);
    const pts = sample((t) => t, s.from, s.to, 360).map(({ x: t }) => {
      const r = fr.eval({ t });
      return { x: r * Math.cos(t), y: r * Math.sin(t) };
    });
    out.push(
      path(
        pts.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)),
        { color: s.color },
      ),
    );
  }
  return out;
}

/** Itens a desenhar para a forma (lança Error se uma expressão for inválida). */
export function previewItems(s: ShapeData): PreviewItem[] {
  switch (s.kind) {
    case 'point':
      return [
        path(arcPoints(s.at, 0.06, 0, 360), { closed: true, fill: true }),
        ...(s.label
          ? [
              {
                type: 'text',
                at: { x: s.at.x + 0.12, y: s.at.y + 0.12 },
                text: s.label,
                anchor: 'right',
                color: 'black',
              } as const,
            ]
          : []),
      ];
    case 'line': {
      const pts =
        s.style === 'wavy' || s.style === 'coil'
          ? styledLine(s.from, s.to, s.style)
          : [s.from, s.to];
      return [
        path(pts, {
          dash: s.style === 'dashed' ? 'dashed' : s.style === 'dotted' ? 'dotted' : 'none',
          arrowEnd: s.arrow === 'end' || s.arrow === 'both',
          arrowStart: s.arrow === 'start' || s.arrow === 'both',
          color: s.color,
        }),
      ];
    }
    case 'polyline':
      return [path(s.pts, { closed: s.closed, fill: s.fill, color: s.color })];
    case 'circle':
      return [path(arcPoints(s.c, s.r, 0, 360), { closed: true, fill: s.fill, color: s.color })];
    case 'arc':
      return [path(arcPoints(s.c, s.r, s.a0, s.a1), { color: s.color })];
    case 'curve':
      return [path(curvePoints(s.p0, s.c1, s.c2, s.p3), { color: s.color })];
    case 'text':
      return [{ type: 'text', at: s.at, text: s.text, anchor: s.anchor, color: 'black' }];
    case 'angle': {
      const mid = (s.a0 + s.a1) / 2;
      return [
        path(arcPoints(s.v, s.r, s.a0, s.a1)),
        ...(s.label
          ? [
              {
                type: 'text',
                at: polar(s.v, s.r * 1.45, mid),
                text: s.label,
                anchor: 'center',
                color: 'black',
              } as const,
            ]
          : []),
      ];
    }
    case 'axes': {
      const out: PreviewItem[] = [];
      if (s.grid) {
        for (let x = Math.ceil(s.xmin); x <= s.xmax; x++)
          out.push(
            path(
              [
                { x, y: s.ymin },
                { x, y: s.ymax },
              ],
              { color: 'gray', thin: true },
            ),
          );
        for (let y = Math.ceil(s.ymin); y <= s.ymax; y++)
          out.push(
            path(
              [
                { x: s.xmin, y },
                { x: s.xmax, y },
              ],
              { color: 'gray', thin: true },
            ),
          );
      }
      out.push(
        path(
          [
            { x: s.xmin, y: 0 },
            { x: s.xmax, y: 0 },
          ],
          { arrowEnd: true },
        ),
        path(
          [
            { x: 0, y: s.ymin },
            { x: 0, y: s.ymax },
          ],
          { arrowEnd: true },
        ),
        { type: 'text', at: { x: s.xmax, y: 0 }, text: '$x$', anchor: 'right', color: 'black' },
        { type: 'text', at: { x: 0, y: s.ymax }, text: '$y$', anchor: 'above', color: 'black' },
      );
      if (s.ticks) {
        for (let x = Math.ceil(s.xmin); x <= s.xmax; x++)
          if (x)
            out.push({
              type: 'text',
              at: { x, y: -0.2 },
              text: String(x),
              anchor: 'below',
              color: 'gray',
            });
        for (let y = Math.ceil(s.ymin); y <= s.ymax; y++)
          if (y)
            out.push({
              type: 'text',
              at: { x: -0.2, y },
              text: String(y),
              anchor: 'left',
              color: 'gray',
            });
      }
      return out;
    }
    case 'plot':
      return plotItems(s);
    case 'field':
      return fieldVectors(s).map(([a, b]) => path([a, b], { arrowEnd: true, color: s.color }));
    case 'piece':
      return expandPiece(s).flatMap(previewItems);
    case 'raw':
      return [];
  }
}

const CSS: Record<string, string> = {
  black: '#111111',
  red: '#dc2626',
  blue: '#2563eb',
  'green!50!black': '#15803d',
  orange: '#ea580c',
  gray: '#9ca3af',
};
export const cssColor = (c: string): string => CSS[c] ?? '#111111';
