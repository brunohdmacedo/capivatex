// Edição geométrica das formas: mover, alças de arrastar e criação com valores iniciais.
import type { Pt, ShapeData } from './model';

export interface Handle {
  key: string;
  at: Pt;
}

const add = (p: Pt, dx: number, dy: number): Pt => ({ x: p.x + dx, y: p.y + dy });
const polar = (c: Pt, r: number, deg: number): Pt => ({
  x: c.x + r * Math.cos((deg * Math.PI) / 180),
  y: c.y + r * Math.sin((deg * Math.PI) / 180),
});
const angleTo = (c: Pt, p: Pt): number => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;
const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const round = (v: number): number => Math.round(v * 100) / 100;
/** a1 sempre no intervalo (a0, a0 + 360]. */
const sweepEnd = (a0: number, a1: number): number => a0 + ((((a1 - a0) % 360) + 360) % 360 || 360);

/** Desloca a forma inteira; formas sem posição própria (gráficos, eixos…) ficam como estão. */
export function translate(s: ShapeData, dx: number, dy: number): ShapeData {
  switch (s.kind) {
    case 'point':
    case 'text':
    case 'piece':
      return { ...s, at: add(s.at, dx, dy) };
    case 'line':
      return { ...s, from: add(s.from, dx, dy), to: add(s.to, dx, dy) };
    case 'polyline':
      return { ...s, pts: s.pts.map((p) => add(p, dx, dy)) };
    case 'circle':
    case 'arc':
      return { ...s, c: add(s.c, dx, dy) };
    case 'curve':
      return {
        ...s,
        p0: add(s.p0, dx, dy),
        c1: add(s.c1, dx, dy),
        c2: add(s.c2, dx, dy),
        p3: add(s.p3, dx, dy),
      };
    case 'angle':
      return { ...s, v: add(s.v, dx, dy) };
    default:
      return s;
  }
}

export function handlesOf(s: ShapeData): Handle[] {
  switch (s.kind) {
    case 'point':
    case 'text':
    case 'piece':
      return [{ key: 'at', at: s.at }];
    case 'line':
      return [
        { key: 'from', at: s.from },
        { key: 'to', at: s.to },
      ];
    case 'polyline':
      return s.pts.map((at, i) => ({ key: `p${i}`, at }));
    case 'circle':
      return [
        { key: 'c', at: s.c },
        { key: 'r', at: add(s.c, s.r, 0) },
      ];
    case 'arc':
      return [
        { key: 'c', at: s.c },
        { key: 'a0', at: polar(s.c, s.r, s.a0) },
        { key: 'a1', at: polar(s.c, s.r, s.a1) },
      ];
    case 'angle':
      return [
        { key: 'v', at: s.v },
        { key: 'a0', at: polar(s.v, s.r, s.a0) },
        { key: 'a1', at: polar(s.v, s.r, s.a1) },
      ];
    case 'curve':
      return [
        { key: 'p0', at: s.p0 },
        { key: 'c1', at: s.c1 },
        { key: 'c2', at: s.c2 },
        { key: 'p3', at: s.p3 },
      ];
    default:
      return [];
  }
}

/** Move uma alça para `p` e devolve a forma atualizada. */
export function moveHandle(s: ShapeData, key: string, p: Pt): ShapeData {
  switch (s.kind) {
    case 'point':
    case 'text':
    case 'piece':
      return { ...s, at: p };
    case 'line':
      return key === 'from' ? { ...s, from: p } : { ...s, to: p };
    case 'polyline':
      return { ...s, pts: s.pts.map((q, i) => (`p${i}` === key ? p : q)) };
    case 'circle':
      return key === 'c' ? { ...s, c: p } : { ...s, r: Math.max(0.05, round(dist(s.c, p))) };
    case 'arc':
      if (key === 'c') return { ...s, c: p };
      if (key === 'a0') {
        const a0 = round(angleTo(s.c, p));
        return { ...s, a0, a1: sweepEnd(a0, s.a1), r: Math.max(0.05, round(dist(s.c, p))) };
      }
      return {
        ...s,
        a1: sweepEnd(s.a0, round(angleTo(s.c, p))),
        r: Math.max(0.05, round(dist(s.c, p))),
      };
    case 'angle':
      if (key === 'v') return { ...s, v: p };
      if (key === 'a0') {
        const a0 = round(angleTo(s.v, p));
        return { ...s, a0, a1: sweepEnd(a0, s.a1) };
      }
      return { ...s, a1: sweepEnd(s.a0, round(angleTo(s.v, p))) };
    case 'curve':
      return { ...s, [key]: p } as ShapeData;
    default:
      return s;
  }
}

/** Valores iniciais de cada tipo de forma (para o botão "adicionar"). */
export function defaultShape(kind: ShapeData['kind'], at: Pt = { x: 0, y: 0 }): ShapeData {
  const { x, y } = at;
  switch (kind) {
    case 'point':
      return { kind, at, label: '$A$' };
    case 'line':
      return { kind, from: at, to: { x: x + 2, y }, arrow: 'none', style: 'solid', color: 'black' };
    case 'polyline':
      return {
        kind,
        pts: [at, { x: x + 2, y }, { x: x + 2, y: y + 1.5 }],
        closed: true,
        fill: false,
        color: 'black',
      };
    case 'circle':
      return { kind, c: at, r: 1, fill: false, color: 'black' };
    case 'arc':
      return { kind, c: at, r: 1, a0: 0, a1: 90, color: 'black' };
    case 'curve':
      return {
        kind,
        p0: at,
        c1: { x: x + 1, y: y + 2 },
        c2: { x: x + 2, y: y + 2 },
        p3: { x: x + 3, y },
        color: 'black',
      };
    case 'text':
      return { kind, at, text: '$A$', anchor: 'center' };
    case 'angle':
      return { kind, v: at, a0: 0, a1: 45, r: 0.8, label: '$\\theta$' };
    case 'axes':
      return { kind, xmin: -4, xmax: 4, ymin: -3, ymax: 3, grid: true, ticks: true };
    case 'plot':
      return {
        kind,
        mode: 'cartesian',
        expr: 'sen(x)',
        expr2: '',
        from: -3,
        to: 3,
        color: 'blue',
        area: 'none',
        other: '',
      };
    case 'field':
      return {
        kind,
        fx: '-y',
        fy: 'x',
        xmin: -3,
        xmax: 3,
        ymin: -3,
        ymax: 3,
        step: 1,
        color: 'black',
      };
    case 'piece':
      return { kind, piece: 'block', at, scale: 1, rot: 0 };
    case 'raw':
      return { kind, code: '' };
  }
}
