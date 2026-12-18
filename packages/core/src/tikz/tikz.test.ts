import { describe, expect, test } from 'vitest';
import {
  defaultShape,
  generate,
  handlesOf,
  moveHandle,
  translate,
  insertionPoint,
  missingPreamble,
  parseTikz,
  PIECES,
  previewItems,
  preambleFor,
  shapeError,
  stripId,
} from './index';
import type { Shape, ShapeData } from './index';

let n = 0;
const S = (d: ShapeData): Shape => ({ ...d, id: `t${++n}` }) as Shape;
const data = (shapes: Shape[]): ShapeData[] => shapes.map(stripId);
const roundTrip = (shapes: Shape[]): ShapeData[] => data(parseTikz(generate(shapes)).shapes);

const line: ShapeData = {
  kind: 'line',
  from: { x: 0, y: 0 },
  to: { x: 2, y: 1.5 },
  arrow: 'end',
  style: 'dashed',
  color: 'red',
};

describe('generate', () => {
  test('linha, círculo e texto viram TikZ legível', () => {
    const code = generate([
      S(line),
      S({ kind: 'circle', c: { x: 1, y: 1 }, r: 0.5, fill: true, color: 'blue' }),
      S({ kind: 'text', at: { x: 0, y: 2 }, text: '$\\theta$', anchor: 'above' }),
    ]);
    expect(code).toContain('\\begin{tikzpicture}');
    expect(code).toContain('\\draw[->,dashed,red] (0,0) -- (2,1.5);');
    expect(code).toContain('\\draw[fill=blue!20,blue] (1,1) circle (0.5);');
    expect(code).toContain('\\node[above] at (0,2) {$\\theta$};');
    expect(code.trim().endsWith('\\end{tikzpicture}')).toBe(true);
  });

  test('gráfico de função usa radianos e corta a tangente nos polos', () => {
    const code = generate([
      S({
        kind: 'plot',
        mode: 'cartesian',
        expr: 'sen(x)',
        expr2: '',
        from: 0,
        to: 6.28,
        color: 'black',
        area: 'none',
        other: '',
      }),
      S({
        kind: 'plot',
        mode: 'cartesian',
        expr: 'tan(x)',
        expr2: '',
        from: -4,
        to: 4,
        color: 'black',
        area: 'none',
        other: '',
      }),
    ]);
    expect(code).toContain('plot ({\\x},{sin((\\x) r)})');
    expect(code.match(/tan\(\(\\x\) r\)/g)!.length).toBeGreaterThanOrEqual(3);
  });

  test('área sob a curva e entre duas curvas', () => {
    const base = {
      kind: 'plot',
      mode: 'cartesian',
      expr: 'x^2',
      expr2: '',
      from: 0,
      to: 2,
      color: 'blue',
      other: '',
    } as const;
    expect(generate([S({ ...base, area: 'axis' })])).toContain('\\fill[blue!25');
    const between = generate([S({ ...base, area: 'between', other: 'x' })]);
    expect(between).toContain('plot[domain=2:0]');
  });

  test('paramétrica e polar', () => {
    const p = generate([
      S({
        kind: 'plot',
        mode: 'param',
        expr: 'cos(t)',
        expr2: 'sen(t)',
        from: 0,
        to: 6.28,
        color: 'black',
        area: 'none',
        other: '',
      }),
    ]);
    expect(p).toContain('plot ({cos((\\t) r)},{sin((\\t) r)})');
    const r = generate([
      S({
        kind: 'plot',
        mode: 'polar',
        expr: '1+cos(theta)',
        expr2: '',
        from: 0,
        to: 6.28,
        color: 'black',
        area: 'none',
        other: '',
      }),
    ]);
    expect(r).toContain('*cos(\\t r)');
  });

  test('peças com fóton pedem a biblioteca de decorações', () => {
    const shapes = [S({ kind: 'piece', piece: 'photon', at: { x: 0, y: 0 }, scale: 1, rot: 0 })];
    expect(preambleFor(shapes).join('\n')).toContain('decorations.pathmorphing');
    expect(preambleFor([S(line)]).join('\n')).not.toContain('usetikzlibrary');
  });

  test('forma com expressão inválida não derruba a geração', () => {
    const bad = S({
      kind: 'plot',
      mode: 'cartesian',
      expr: '2x+',
      expr2: '',
      from: 0,
      to: 1,
      color: 'black',
      area: 'none',
      other: '',
    });
    expect(generate([bad])).toContain('com erro');
    expect(shapeError(stripId(bad))).toBeTruthy();
  });
});

describe('ida e volta (gerar → ler)', () => {
  test('formas simples voltam idênticas', () => {
    const shapes = [
      S(line),
      S({ kind: 'point', at: { x: 1, y: 2 }, label: '$A$' }),
      S({
        kind: 'polyline',
        pts: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
        ],
        closed: true,
        fill: true,
        color: 'green!50!black',
      }),
      S({ kind: 'circle', c: { x: 2, y: 2 }, r: 1, fill: false, color: 'black' }),
      S({ kind: 'arc', c: { x: 1, y: 1 }, r: 1, a0: 30, a1: 120, color: 'orange' }),
      S({
        kind: 'curve',
        p0: { x: 0, y: 0 },
        c1: { x: 1, y: 2 },
        c2: { x: 2, y: 2 },
        p3: { x: 3, y: 0 },
        color: 'black',
      }),
      S({ kind: 'text', at: { x: 3, y: 3 }, text: 'olá {x}', anchor: 'left' }),
    ];
    expect(roundTrip(shapes)).toEqual(data(shapes));
  });

  test('gráficos, eixos, campo, ângulo, peças e fóton voltam pelo comentário', () => {
    const shapes = [
      S({ kind: 'axes', xmin: -3, xmax: 3, ymin: -2, ymax: 2, grid: true, ticks: true }),
      S({
        kind: 'plot',
        mode: 'cartesian',
        expr: 'x^2',
        expr2: '',
        from: -2,
        to: 2,
        color: 'blue',
        area: 'axis',
        other: '',
      }),
      S({
        kind: 'field',
        fx: '-y',
        fy: 'x',
        xmin: -2,
        xmax: 2,
        ymin: -2,
        ymax: 2,
        step: 1,
        color: 'black',
      }),
      S({ kind: 'angle', v: { x: 0, y: 0 }, a0: 0, a1: 40, r: 0.6, label: '$\\alpha$' }),
      S({ kind: 'piece', piece: 'spring', at: { x: 1, y: 1 }, scale: 1.5, rot: 30 }),
      S({
        kind: 'line',
        from: { x: 0, y: 0 },
        to: { x: 2, y: 0 },
        arrow: 'none',
        style: 'wavy',
        color: 'black',
      }),
    ];
    expect(roundTrip(shapes)).toEqual(data(shapes));
  });

  test('toda peça da biblioteca volta e gera TikZ', () => {
    for (const p of PIECES) {
      const shapes = [S({ kind: 'piece', piece: p.id, at: { x: 1, y: 1 }, scale: 1, rot: 0 })];
      expect(roundTrip(shapes)).toEqual(data(shapes));
      expect(previewItems(stripId(shapes[0]!)).length).toBeGreaterThan(0);
    }
    expect(PIECES.length).toBeGreaterThanOrEqual(28);
  });

  test('código editado à mão numa forma marcada vira raw, sem perder nada', () => {
    const code = generate([
      S({ kind: 'piece', piece: 'resistor', at: { x: 0, y: 0 }, scale: 1, rot: 0 }),
    ]).replace('0.5,0', '0.7,0');
    const got = parseTikz(code).shapes;
    expect(got.every((s) => s.kind !== 'piece')).toBe(true);
    expect(generate(got)).toContain('0.7,0');
  });

  test('TikZ que o app não entende fica como raw, na mesma ordem', () => {
    const code =
      '\\begin{tikzpicture}\n  \\draw (0,0) -- (1,1);\n  \\shade[ball color=red] (2,2) circle (1);\n  \\draw (1,1) -- (2,0);\n\\end{tikzpicture}';
    const { shapes } = parseTikz(code);
    expect(shapes.map((s) => s.kind)).toEqual(['line', 'raw', 'line']);
    expect(generate(shapes)).toContain('\\shade[ball color=red] (2,2) circle (1);');
  });

  test('lê a escala do tikzpicture e corpo sem ambiente', () => {
    expect(parseTikz('\\begin{tikzpicture}[scale=1.5]\n\\end{tikzpicture}').options.scale).toBe(
      1.5,
    );
    expect(parseTikz('\\draw (0,0) -- (1,0);').shapes).toHaveLength(1);
    expect(generate([], { scale: 2 })).toContain('[scale=2]');
  });
});

describe('previewItems', () => {
  test('função gera caminho e peça de mola tem vários pontos', () => {
    const items = previewItems({
      kind: 'plot',
      mode: 'cartesian',
      expr: 'x^2',
      expr2: '',
      from: -1,
      to: 1,
      color: 'black',
      area: 'none',
      other: '',
    });
    expect(items[0]).toMatchObject({ type: 'path' });
    const wavy = previewItems({
      kind: 'line',
      from: { x: 0, y: 0 },
      to: { x: 2, y: 0 },
      arrow: 'none',
      style: 'wavy',
      color: 'black',
    });
    expect((wavy[0] as { pts: unknown[] }).pts.length).toBeGreaterThan(20);
  });
});

describe('missingPreamble', () => {
  test('não repete o que o documento já carrega', () => {
    const doc =
      '\\usepackage[utf8]{inputenc}\n\\usepackage{amsmath,tikz}\n\\usetikzlibrary{arrows}';
    expect(missingPreamble(doc, ['\\usepackage{tikz}'])).toEqual([]);
    expect(missingPreamble('\\usepackage{amsmath}', ['\\usepackage{tikz}'])).toEqual([
      '\\usepackage{tikz}',
    ]);
    expect(missingPreamble(doc, ['\\usetikzlibrary{decorations.pathmorphing}'])).toHaveLength(1);
    expect(missingPreamble(doc, ['\\usetikzlibrary{arrows}'])).toEqual([]);
  });
});

describe('edição', () => {
  test('mover a forma e arrastar alças', () => {
    const c = defaultShape('circle');
    expect(translate(c, 1, 2)).toMatchObject({ c: { x: 1, y: 2 } });
    expect(moveHandle(c, 'r', { x: 3, y: 0 })).toMatchObject({ r: 3 });
    const arc = defaultShape('arc');
    expect(moveHandle(arc, 'a1', { x: 0, y: 2 })).toMatchObject({ a1: 90, r: 2 });
    expect(handlesOf(arc).map((h) => h.key)).toEqual(['c', 'a0', 'a1']);
  });

  test('toda forma criada gera código sem erro e volta do código', () => {
    const kinds = [
      'point',
      'line',
      'polyline',
      'circle',
      'arc',
      'curve',
      'text',
      'angle',
      'axes',
      'plot',
      'field',
      'piece',
    ] as const;
    const shapes = kinds.map((k) => S(defaultShape(k)));
    expect(generate(shapes)).not.toContain('com erro');
    expect(roundTrip(shapes)).toEqual(data(shapes));
  });
});

describe('insertionPoint', () => {
  const doc = '\\documentclass{article}\n\\begin{document}\n\\maketitle\nTexto\n\\end{document}';
  test('cursor no preâmbulo cai depois do título', () => {
    const at = insertionPoint(doc, 0);
    expect(doc.slice(0, at).endsWith('\\maketitle\n')).toBe(true);
  });
  test('cursor no corpo fica onde está; depois do fim volta para antes dele', () => {
    const body = doc.indexOf('Texto');
    expect(insertionPoint(doc, body)).toBe(body);
    expect(insertionPoint(doc, doc.length)).toBe(doc.lastIndexOf('\\end{document}'));
  });
  test('sem \\begin{document} usa o cursor', () => {
    expect(insertionPoint('abc', 2)).toBe(2);
  });
});
