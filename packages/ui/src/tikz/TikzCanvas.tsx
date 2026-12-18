import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import {
  cssColor,
  defaultShape,
  handlesOf,
  moveHandle,
  previewItems,
  stripId,
  translate,
  type Pt,
  type Shape,
  type ShapeData,
} from 'capivatex-core';
import { prettyMath } from './strings';

export type Tool =
  | 'select'
  | 'point'
  | 'line'
  | 'arrow'
  | 'circle'
  | 'arc'
  | 'angle'
  | 'curve'
  | 'text'
  | 'polyline'
  | 'piece';

interface View {
  ox: number;
  oy: number;
  k: number;
}

type Drag =
  | { type: 'move'; id: string; last: Pt; moved: boolean }
  | { type: 'handle'; id: string; key: string; moved: boolean }
  | { type: 'create'; tool: Tool; start: Pt }
  | { type: 'pan'; x: number; y: number };

interface Props {
  shapes: Shape[];
  selectedId: string | null;
  tool: Tool;
  piece: string;
  snap: boolean;
  onSelect(id: string | null): void;
  /** Cria uma forma nova (registrada no histórico). */
  onAdd(s: ShapeData): void;
  /** Altera uma forma durante o arrasto; `begin` marca o início (registra o desfazer). */
  onEdit(id: string, fn: (s: ShapeData) => ShapeData, begin: boolean): void;
}

const HIT_PX = 8;
const ARROW_PX = 9;

const toScreen = (v: View, p: Pt): [number, number] => [v.ox + p.x * v.k, v.oy - p.y * v.k];

function arrowHead(v: View, tip: Pt, from: Pt): string {
  const [tx, ty] = toScreen(v, tip);
  const [fx, fy] = toScreen(v, from);
  const a = Math.atan2(ty - fy, tx - fx);
  const wing = (d: number): string =>
    `${(tx - ARROW_PX * Math.cos(a + d)).toFixed(1)},${(ty - ARROW_PX * Math.sin(a + d)).toFixed(1)}`;
  return `M${wing(0.4)}L${tx.toFixed(1)},${ty.toFixed(1)}L${wing(-0.4)}`;
}

const distToSegment = (p: [number, number], a: [number, number], b: [number, number]): number => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
};

function safeItems(s: ShapeData) {
  try {
    return previewItems(s);
  } catch {
    return [];
  }
}

/** Quadro de desenho em SVG: malha, formas, alças, criação e seleção por clique. */
export function TikzCanvas({
  shapes,
  selectedId,
  tool,
  piece,
  snap,
  onSelect,
  onAdd,
  onEdit,
}: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>({ ox: 70, oy: 360, k: 40 });
  const drag = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<ShapeData | null>(null);
  const [poly, setPoly] = useState<Pt[]>([]);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [size, setSize] = useState({ w: 800, h: 500 });
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    // Origem inicial: perto do canto inferior esquerdo, deixando espaço para o 1º quadrante.
    setView((v) => ({
      ...v,
      ox: Math.round(el.clientWidth * 0.3),
      oy: Math.round(el.clientHeight * 0.7),
    }));
    return () => ro.disconnect();
  }, []);

  const items = useMemo(
    () => shapes.map((s) => ({ shape: s, items: safeItems(stripId(s)) })),
    [shapes],
  );

  const toWorld = (e: { clientX: number; clientY: number }, round = true): Pt => {
    const r = svg.current!.getBoundingClientRect();
    const x = (e.clientX - r.left - view.ox) / view.k;
    const y = (view.oy - (e.clientY - r.top)) / view.k;
    const q = snap && round ? 0.5 : 0.01;
    return { x: Math.round(x / q) * q, y: Math.round(y / q) * q };
  };
  const toPx = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const hitTest = (e: PointerEvent): string | null => {
    const p = toPx(e);
    for (let i = items.length - 1; i >= 0; i--) {
      const { shape, items: its } = items[i]!;
      for (const it of its) {
        if (it.type === 'text') {
          const [sx, sy] = toScreen(view, it.at);
          if (Math.hypot(p[0] - sx, p[1] - sy) < 16) return shape.id;
        } else {
          const pts = it.pts.map((q) => toScreen(view, q));
          const n = it.closed ? pts.length : pts.length - 1;
          for (let j = 0; j < n; j++)
            if (distToSegment(p, pts[j]!, pts[(j + 1) % pts.length]!) < HIT_PX) return shape.id;
        }
      }
    }
    return null;
  };

  const handleAt = (e: PointerEvent): { id: string; key: string } | null => {
    const sel = shapes.find((s) => s.id === selectedId);
    if (!sel) return null;
    const p = toPx(e);
    for (const h of handlesOf(stripId(sel))) {
      const [sx, sy] = toScreen(view, h.at);
      if (Math.hypot(p[0] - sx, p[1] - sy) < 9) return { id: sel.id, key: h.key };
    }
    return null;
  };

  const finishPoly = (): void => {
    if (poly.length >= 2)
      onAdd({ kind: 'polyline', pts: poly, closed: true, fill: false, color: 'black' });
    setPoly([]);
  };

  const onDown = (e: PointerEvent<SVGSVGElement>): void => {
    svg.current?.setPointerCapture(e.pointerId);
    const w = toWorld(e);
    if (e.button === 1 || (tool === 'select' && !hitTest(e) && !handleAt(e))) {
      if (tool === 'select' && e.button !== 1) onSelect(null);
      const [px, py] = toPx(e);
      drag.current = { type: 'pan', x: px, y: py };
      return;
    }
    if (tool === 'select') {
      const h = handleAt(e);
      if (h) {
        drag.current = { type: 'handle', id: h.id, key: h.key, moved: false };
        return;
      }
      const id = hitTest(e)!;
      onSelect(id);
      drag.current = { type: 'move', id, last: w, moved: false };
      return;
    }
    if (tool === 'polyline') {
      setPoly((pts) => [...pts, w]);
      return;
    }
    if (tool === 'point') return void onAdd(defaultShape('point', w));
    if (tool === 'text') return void onAdd(defaultShape('text', w));
    if (tool === 'angle') return void onAdd(defaultShape('angle', w));
    if (tool === 'curve') return void onAdd(defaultShape('curve', w));
    if (tool === 'piece') return void onAdd({ ...defaultShape('piece', w), piece } as ShapeData);
    drag.current = { type: 'create', tool, start: w };
  };

  const onMove = (e: PointerEvent<SVGSVGElement>): void => {
    const d = drag.current;
    setCursor(toWorld(e));
    if (!d) return;
    if (d.type === 'pan') {
      const [px, py] = toPx(e);
      setView((v) => ({ ...v, ox: v.ox + px - d.x, oy: v.oy + py - d.y }));
      drag.current = { type: 'pan', x: px, y: py };
    } else if (d.type === 'move') {
      const w = toWorld(e);
      const [dx, dy] = [w.x - d.last.x, w.y - d.last.y];
      if (dx === 0 && dy === 0) return;
      onEdit(d.id, (s) => translate(s, dx, dy), !d.moved);
      drag.current = { ...d, last: w, moved: true };
    } else if (d.type === 'handle') {
      const w = toWorld(e);
      onEdit(d.id, (s) => moveHandle(s, d.key, w), !d.moved);
      drag.current = { ...d, moved: true };
    } else {
      const w = toWorld(e);
      setDraft(buildDraft(d.tool, d.start, w));
    }
  };

  const onUp = (): void => {
    const d = drag.current;
    drag.current = null;
    if (d?.type === 'create' && draft) {
      onAdd(draft);
    }
    setDraft(null);
  };

  const onWheel = (e: WheelEvent<SVGSVGElement>): void => {
    const [px, py] = toPx(e);
    const f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setView((v) => {
      const k = Math.min(200, Math.max(8, v.k * f));
      const r = k / v.k;
      return { k, ox: px - (px - v.ox) * r, oy: py - (py - v.oy) * r };
    });
  };

  const draw = (
    list: { shape: Shape | ShapeData; items: ReturnType<typeof previewItems> }[],
    preview = false,
  ) =>
    list.map(({ shape, items: its }, i) => {
      const id = 'id' in shape ? shape.id : `draft${i}`;
      const sel = !preview && id === selectedId;
      return (
        <g key={id} opacity={preview ? 0.6 : 1}>
          {its.map((it, j) => {
            if (it.type === 'text') {
              const [sx, sy] = toScreen(view, it.at);
              const anchor =
                it.anchor === 'left' ? 'end' : it.anchor === 'right' ? 'start' : 'middle';
              const dy = it.anchor === 'above' ? -6 : it.anchor === 'below' ? 14 : 4;
              return (
                <text
                  key={j}
                  x={sx}
                  y={sy + dy}
                  textAnchor={anchor}
                  fontSize={13}
                  fill={cssColor(it.color)}
                >
                  {prettyMath(it.text)}
                </text>
              );
            }
            const pts = it.pts.map((q) => toScreen(view, q));
            if (pts.length < 2) return null;
            const d = `M${pts.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join('L')}${it.closed ? 'Z' : ''}`;
            const col = sel ? '#2563eb' : cssColor(it.color);
            return (
              <g key={j}>
                <path
                  d={d}
                  fill={it.fill ? cssColor(it.color) : 'none'}
                  fillOpacity={it.fill ? 0.2 : 0}
                  stroke={col}
                  strokeWidth={it.thin ? 0.6 : sel ? 2.4 : 1.6}
                  strokeDasharray={
                    it.dash === 'dashed' ? '7 5' : it.dash === 'dotted' ? '2 4' : undefined
                  }
                  strokeLinejoin="round"
                />
                {it.arrowEnd && (
                  <path
                    d={arrowHead(view, it.pts[it.pts.length - 1]!, it.pts[it.pts.length - 2]!)}
                    fill="none"
                    stroke={col}
                    strokeWidth={1.6}
                  />
                )}
                {it.arrowStart && (
                  <path
                    d={arrowHead(view, it.pts[0]!, it.pts[1]!)}
                    fill="none"
                    stroke={col}
                    strokeWidth={1.6}
                  />
                )}
              </g>
            );
          })}
        </g>
      );
    });

  const sel = shapes.find((s) => s.id === selectedId);
  const step = view.k >= 24 ? 1 : view.k >= 12 ? 2 : 5;
  const { w, h } = size;
  const gx0 = Math.floor(-view.ox / view.k / step) * step;
  const gx1 = Math.ceil((w - view.ox) / view.k / step) * step;
  const gy0 = Math.floor((view.oy - h) / view.k / step) * step;
  const gy1 = Math.ceil(view.oy / view.k / step) * step;
  const vlines = Array.from(
    { length: Math.max(0, (gx1 - gx0) / step + 1) },
    (_, i) => gx0 + i * step,
  );
  const hlines = Array.from(
    { length: Math.max(0, (gy1 - gy0) / step + 1) },
    (_, i) => gy0 + i * step,
  );

  return (
    <svg
      ref={svg}
      className="h-full w-full touch-none select-none bg-white text-black"
      data-testid="tikz-canvas"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onDoubleClick={() => tool === 'polyline' && finishPoly()}
      onWheel={onWheel}
      style={{ cursor: tool === 'select' ? 'default' : 'crosshair' }}
    >
      <g stroke="#e5e7eb" strokeWidth={1}>
        {vlines.map((x) => {
          const sx = view.ox + x * view.k;
          return <line key={`v${x}`} x1={sx} x2={sx} y1={0} y2={h} />;
        })}
        {hlines.map((y) => {
          const sy = view.oy - y * view.k;
          return <line key={`h${y}`} x1={0} x2={w} y1={sy} y2={sy} />;
        })}
      </g>
      <g stroke="#9ca3af" strokeWidth={1.2}>
        <line x1={0} x2={w} y1={view.oy} y2={view.oy} />
        <line x1={view.ox} x2={view.ox} y1={0} y2={h} />
      </g>
      {draw(items)}
      {draft && draw([{ shape: draft, items: safeItems(draft) }], true)}
      {poly.length > 0 && (
        <path
          d={`M${[...poly, ...(cursor ? [cursor] : [])].map((q) => toScreen(view, q).join(',')).join('L')}`}
          fill="none"
          stroke="#2563eb"
          strokeDasharray="4 3"
        />
      )}
      {sel &&
        handlesOf(stripId(sel)).map((hd) => {
          const [sx, sy] = toScreen(view, hd.at);
          return (
            <circle
              key={hd.key}
              cx={sx}
              cy={sy}
              r={5.5}
              fill="#fff"
              stroke="#2563eb"
              strokeWidth={2}
              data-testid="tikz-handle"
            />
          );
        })}
      {cursor && (
        <text x={8} y={h - 8} fontSize={11} fill="#6b7280">
          ({cursor.x}, {cursor.y})
        </text>
      )}
    </svg>
  );
}

function buildDraft(tool: Tool, a: Pt, b: Pt): ShapeData | null {
  const r = Math.hypot(b.x - a.x, b.y - a.y);
  if (tool === 'line' || tool === 'arrow')
    return {
      kind: 'line',
      from: a,
      to: b,
      arrow: tool === 'arrow' ? 'end' : 'none',
      style: 'solid',
      color: 'black',
    };
  if (r < 0.05) return null;
  if (tool === 'circle')
    return { kind: 'circle', c: a, r: Math.round(r * 100) / 100, fill: false, color: 'black' };
  if (tool === 'arc')
    return { kind: 'arc', c: a, r: Math.round(r * 100) / 100, a0: 0, a1: 90, color: 'black' };
  return null;
}
