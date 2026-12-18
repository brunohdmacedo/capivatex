// Peças prontas (mecânica, circuitos, Feynman), desenhadas só com formas simples:
// assim a mesma peça aparece na tela e vira TikZ puro, sem pacotes extras.
import type { ShapeData } from './model';

export type PieceCategory = 'mechanics' | 'circuits' | 'feynman';

export interface PieceDef {
  id: string;
  category: PieceCategory;
  pt: string;
  en: string;
  /** Formas na posição local (origem = ponto de ligação principal). */
  build(): ShapeData[];
}

const K = 'black';
const line = (
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  extra: Partial<Extract<ShapeData, { kind: 'line' }>> = {},
): ShapeData => ({
  kind: 'line',
  from: { x: x0, y: y0 },
  to: { x: x1, y: y1 },
  arrow: 'none',
  style: 'solid',
  color: K,
  ...extra,
});
const poly = (pts: [number, number][], closed = false, fill = false): ShapeData => ({
  kind: 'polyline',
  pts: pts.map(([x, y]) => ({ x, y })),
  closed,
  fill,
  color: K,
});
const circle = (x: number, y: number, r: number, fill = false): ShapeData => ({
  kind: 'circle',
  c: { x, y },
  r,
  fill,
  color: K,
});
const arc = (x: number, y: number, r: number, a0: number, a1: number): ShapeData => ({
  kind: 'arc',
  c: { x, y },
  r,
  a0,
  a1,
  color: K,
});
const text = (x: number, y: number, t: string): ShapeData => ({
  kind: 'text',
  at: { x, y },
  text: t,
  anchor: 'center',
});
const dot = (x: number, y: number): ShapeData => circle(x, y, 0.06, true);

/** Hachura de parede/chão: traços inclinados ao longo de um segmento horizontal. */
const hatch = (x0: number, x1: number, y: number, n: number): ShapeData[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const x = x0 + ((x1 - x0) * i) / n;
    return line(x, y, x - 0.2, y - 0.2);
  });

const wire = (a: number, b: number): ShapeData => line(a, 0, b, 0);

export const PIECES: readonly PieceDef[] = [
  // ---- Mecânica ----
  {
    id: 'block',
    category: 'mechanics',
    pt: 'Bloco',
    en: 'Block',
    build: () => [
      poly(
        [
          [0, 0],
          [1.6, 0],
          [1.6, 1],
          [0, 1],
        ],
        true,
      ),
      text(0.8, 0.5, '$m$'),
    ],
  },
  {
    id: 'cart',
    category: 'mechanics',
    pt: 'Carrinho',
    en: 'Cart',
    build: () => [
      poly(
        [
          [0, 0.3],
          [2, 0.3],
          [2, 1],
          [0, 1],
        ],
        true,
      ),
      circle(0.5, 0.15, 0.15),
      circle(1.5, 0.15, 0.15),
    ],
  },
  {
    id: 'incline',
    category: 'mechanics',
    pt: 'Plano inclinado',
    en: 'Inclined plane',
    build: () => [
      poly(
        [
          [0, 0],
          [4, 0],
          [0, 2.4],
        ],
        true,
      ),
      arc(4, 0, 0.7, 149, 180),
      text(3.1, 0.18, '$\\theta$'),
    ],
  },
  {
    id: 'spring',
    category: 'mechanics',
    pt: 'Mola',
    en: 'Spring',
    build: () => [
      poly([
        [0, 0],
        [0.4, 0],
        [0.55, 0.3],
        [0.85, -0.3],
        [1.15, 0.3],
        [1.45, -0.3],
        [1.75, 0.3],
        [2.05, -0.3],
        [2.2, 0],
        [2.6, 0],
      ]),
    ],
  },
  {
    id: 'damper',
    category: 'mechanics',
    pt: 'Amortecedor',
    en: 'Damper',
    build: () => [
      line(0, 0, 0.8, 0),
      poly([
        [0.8, 0.3],
        [1.5, 0.3],
      ]),
      poly([
        [0.8, -0.3],
        [1.5, -0.3],
      ]),
      line(0.8, 0.3, 0.8, -0.3),
      line(1.1, 0.2, 1.1, -0.2),
      line(1.1, 0, 2, 0),
    ],
  },
  {
    id: 'pulley',
    category: 'mechanics',
    pt: 'Roldana',
    en: 'Pulley',
    build: () => [
      circle(0, 0, 0.6),
      circle(0, 0, 0.06, true),
      line(0, 0, 0, 1.2),
      line(-0.5, 1.2, 0.5, 1.2),
    ],
  },
  {
    id: 'pendulum',
    category: 'mechanics',
    pt: 'Pêndulo',
    en: 'Pendulum',
    build: () => [
      line(-0.8, 0, 0.8, 0),
      ...hatch(-0.8, 0.8, 0, 6),
      line(0, 0, 0.9, -2),
      circle(0.9, -2, 0.25),
      line(0, 0, 0, -2.2, { style: 'dashed' }),
      arc(0, 0, 0.9, -90, -65),
    ],
  },
  {
    id: 'wall',
    category: 'mechanics',
    pt: 'Parede',
    en: 'Wall',
    build: () => [
      line(0, 0, 0, 2),
      ...Array.from({ length: 8 }, (_, i) => line(0, (2 * i) / 7, -0.2, (2 * i) / 7 + 0.2)),
    ],
  },
  {
    id: 'floor',
    category: 'mechanics',
    pt: 'Chão',
    en: 'Floor',
    build: () => [line(0, 0, 4, 0), ...hatch(0.2, 4, 0, 10)],
  },
  {
    id: 'force',
    category: 'mechanics',
    pt: 'Força (vetor)',
    en: 'Force (vector)',
    build: () => [line(0, 0, 1.6, 0, { arrow: 'end', color: 'red' }), text(0.8, 0.3, '$\\vec F$')],
  },
  {
    id: 'weight',
    category: 'mechanics',
    pt: 'Peso',
    en: 'Weight',
    build: () => [
      line(0, 0, 0, -1.4, { arrow: 'end', color: 'blue' }),
      text(0.35, -0.7, '$\\vec P$'),
    ],
  },
  // ---- Circuitos ----
  {
    id: 'resistor',
    category: 'circuits',
    pt: 'Resistor',
    en: 'Resistor',
    build: () => [
      poly([
        [0, 0],
        [0.5, 0],
        [0.65, 0.25],
        [0.95, -0.25],
        [1.25, 0.25],
        [1.55, -0.25],
        [1.7, 0],
        [2.2, 0],
      ]),
    ],
  },
  {
    id: 'capacitor',
    category: 'circuits',
    pt: 'Capacitor',
    en: 'Capacitor',
    build: () => [
      wire(0, 0.9),
      line(0.9, 0.4, 0.9, -0.4),
      line(1.2, 0.4, 1.2, -0.4),
      wire(1.2, 2.1),
    ],
  },
  {
    id: 'battery',
    category: 'circuits',
    pt: 'Pilha / bateria',
    en: 'Battery',
    build: () => [
      wire(0, 0.9),
      line(0.9, 0.5, 0.9, -0.5),
      line(1.2, 0.25, 1.2, -0.25),
      wire(1.2, 2.1),
      text(0.7, 0.6, '$+$'),
    ],
  },
  {
    id: 'inductor',
    category: 'circuits',
    pt: 'Indutor',
    en: 'Inductor',
    build: () => [
      wire(0, 0.4),
      arc(0.6, 0, 0.2, 180, 0),
      arc(1, 0, 0.2, 180, 0),
      arc(1.4, 0, 0.2, 180, 0),
      arc(1.8, 0, 0.2, 180, 0),
      wire(2, 2.4),
    ],
  },
  {
    id: 'switch-open',
    category: 'circuits',
    pt: 'Chave aberta',
    en: 'Open switch',
    build: () => [wire(0, 0.5), line(0.5, 0, 1.4, 0.5), wire(1.5, 2), dot(0.5, 0), dot(1.5, 0)],
  },
  {
    id: 'switch-closed',
    category: 'circuits',
    pt: 'Chave fechada',
    en: 'Closed switch',
    build: () => [wire(0, 0.5), line(0.5, 0, 1.5, 0), wire(1.5, 2), dot(0.5, 0), dot(1.5, 0)],
  },
  {
    id: 'lamp',
    category: 'circuits',
    pt: 'Lâmpada',
    en: 'Lamp',
    build: () => [
      wire(0, 0.6),
      circle(1, 0, 0.4),
      line(0.72, 0.28, 1.28, -0.28),
      line(0.72, -0.28, 1.28, 0.28),
      wire(1.4, 2),
    ],
  },
  {
    id: 'ac-source',
    category: 'circuits',
    pt: 'Fonte AC',
    en: 'AC source',
    build: () => [wire(0, 0.6), circle(1, 0, 0.4), text(1, 0, '$\\sim$'), wire(1.4, 2)],
  },
  {
    id: 'ammeter',
    category: 'circuits',
    pt: 'Amperímetro',
    en: 'Ammeter',
    build: () => [wire(0, 0.6), circle(1, 0, 0.4), text(1, 0, 'A'), wire(1.4, 2)],
  },
  {
    id: 'voltmeter',
    category: 'circuits',
    pt: 'Voltímetro',
    en: 'Voltmeter',
    build: () => [wire(0, 0.6), circle(1, 0, 0.4), text(1, 0, 'V'), wire(1.4, 2)],
  },
  {
    id: 'diode',
    category: 'circuits',
    pt: 'Diodo',
    en: 'Diode',
    build: () => [
      wire(0, 0.8),
      poly(
        [
          [0.8, 0.35],
          [0.8, -0.35],
          [1.4, 0],
        ],
        true,
      ),
      line(1.4, 0.35, 1.4, -0.35),
      wire(1.4, 2.2),
    ],
  },
  {
    id: 'ground',
    category: 'circuits',
    pt: 'Terra',
    en: 'Ground',
    build: () => [
      line(0, 0, 0, -0.4),
      line(-0.4, -0.4, 0.4, -0.4),
      line(-0.26, -0.55, 0.26, -0.55),
      line(-0.12, -0.7, 0.12, -0.7),
    ],
  },
  {
    id: 'junction',
    category: 'circuits',
    pt: 'Nó (junção)',
    en: 'Junction',
    build: () => [circle(0, 0, 0.09, true)],
  },
  // ---- Feynman ----
  {
    id: 'fermion',
    category: 'feynman',
    pt: 'Férmion',
    en: 'Fermion',
    build: () => [line(0, 0, 2, 0, { arrow: 'end' })],
  },
  {
    id: 'antifermion',
    category: 'feynman',
    pt: 'Antiférmion',
    en: 'Antifermion',
    build: () => [line(0, 0, 2, 0, { arrow: 'start' })],
  },
  {
    id: 'photon',
    category: 'feynman',
    pt: 'Fóton',
    en: 'Photon',
    build: () => [line(0, 0, 2, 0, { style: 'wavy' })],
  },
  {
    id: 'gluon',
    category: 'feynman',
    pt: 'Glúon',
    en: 'Gluon',
    build: () => [line(0, 0, 2, 0, { style: 'coil' })],
  },
  {
    id: 'scalar',
    category: 'feynman',
    pt: 'Escalar',
    en: 'Scalar',
    build: () => [line(0, 0, 2, 0, { style: 'dashed' })],
  },
  {
    id: 'vertex',
    category: 'feynman',
    pt: 'Vértice',
    en: 'Vertex',
    build: () => [circle(0, 0, 0.07, true)],
  },
];

export const pieceById = (id: string): PieceDef | undefined => PIECES.find((p) => p.id === id);
