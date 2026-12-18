// Modelo de uma figura TikZ: uma lista de formas. O código é gerado a partir dela (generate.ts)
// e o código existente volta a virar formas (parse.ts).

export interface Pt {
  x: number;
  y: number;
}

export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'wavy' | 'coil';
export type Arrow = 'none' | 'end' | 'start' | 'both';
export type Anchor = 'center' | 'above' | 'below' | 'left' | 'right';
export const COLORS = ['black', 'red', 'blue', 'green!50!black', 'orange', 'gray'] as const;

interface Base {
  /** Identificador estável na interface; não vai para o código. */
  id: string;
}

export type Shape = Base &
  (
    | { kind: 'point'; at: Pt; label: string }
    | { kind: 'line'; from: Pt; to: Pt; arrow: Arrow; style: LineStyle; color: string }
    | { kind: 'polyline'; pts: Pt[]; closed: boolean; fill: boolean; color: string }
    | { kind: 'circle'; c: Pt; r: number; fill: boolean; color: string }
    | { kind: 'arc'; c: Pt; r: number; a0: number; a1: number; color: string }
    | { kind: 'curve'; p0: Pt; c1: Pt; c2: Pt; p3: Pt; color: string }
    | { kind: 'text'; at: Pt; text: string; anchor: Anchor }
    | { kind: 'angle'; v: Pt; a0: number; a1: number; r: number; label: string }
    | {
        kind: 'axes';
        xmin: number;
        xmax: number;
        ymin: number;
        ymax: number;
        grid: boolean;
        ticks: boolean;
      }
    | {
        kind: 'plot';
        mode: 'cartesian' | 'param' | 'polar';
        /** y = f(x) · x(t) · r(θ) */
        expr: string;
        /** y(t) nas paramétricas */
        expr2: string;
        from: number;
        to: number;
        color: string;
        /** Área sob a curva (eixo x) ou entre esta e `other`. */
        area: 'none' | 'axis' | 'between';
        other: string;
      }
    | {
        kind: 'field';
        fx: string;
        fy: string;
        xmin: number;
        xmax: number;
        ymin: number;
        ymax: number;
        step: number;
        color: string;
      }
    | { kind: 'piece'; piece: string; at: Pt; scale: number; rot: number }
    | { kind: 'raw'; code: string }
  );

export type ShapeKind = Shape['kind'];
/** Forma sem o id (é o que vai no comentário de volta do código). */
export type ShapeData = Shape extends infer S ? (S extends Base ? Omit<S, 'id'> : never) : never;

export const DEFAULT_COLOR = 'black';
