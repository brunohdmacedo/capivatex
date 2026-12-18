// Código TikZ → formas. Reconhece o que o gerador escreve (e TikZ simples à mão);
// o que não entende fica como "raw", intacto, na mesma posição.
import { bodyLines, MARK, needsMark, type FigureOptions } from './generate';
import type { Anchor, Arrow, Pt, Shape, ShapeData } from './model';

const N = String.raw`(-?\d*\.?\d+)`;
const P = String.raw`\(\s*${N}\s*,\s*${N}\s*\)`;
const PN = String.raw`\(\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*\)`;
const OPT = String.raw`(?:\[([^\]]*)\])?`;
const pt = (x: string | undefined, y: string | undefined): Pt => ({ x: Number(x), y: Number(y) });

const re = {
  poly: new RegExp(String.raw`^\\draw${OPT}\s*(${PN}(?:\s*--\s*${PN})+)(\s*--\s*cycle)?\s*;$`),
  circle: new RegExp(String.raw`^\\draw${OPT}\s*${P}\s*circle\s*\(\s*${N}\s*\)\s*;$`),
  point: new RegExp(
    String.raw`^\\fill${OPT}\s*${P}\s*circle\s*\(1\.5pt\)(?:\s*node\[above right\]\s*\{(.*)\})?\s*;$`,
  ),
  arc: new RegExp(
    String.raw`^\\draw${OPT}\s*${P}\s*arc\s*\(\s*${N}\s*:\s*${N}\s*:\s*${N}\s*\)\s*;$`,
  ),
  curve: new RegExp(
    String.raw`^\\draw${OPT}\s*${P}\s*\.\.\s*controls\s*${P}\s*and\s*${P}\s*\.\.\s*${P}\s*;$`,
  ),
  text: new RegExp(String.raw`^\\node${OPT}\s*at\s*${P}\s*\{(.*)\}\s*;$`),
};

interface Opts {
  arrow: Arrow;
  dashed: boolean;
  dotted: boolean;
  fill: boolean;
  color: string;
  anchor: Anchor;
}

/** Lê a lista de opções; null se houver algo que o desenho não representa. */
function readOpts(src: string | undefined): Opts | null {
  const o: Opts = {
    arrow: 'none',
    dashed: false,
    dotted: false,
    fill: false,
    color: 'black',
    anchor: 'center',
  };
  if (!src) return o;
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of src) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  for (const raw of parts.map((p) => p.trim()).filter(Boolean)) {
    if (raw === '->') o.arrow = 'end';
    else if (raw === '<-') o.arrow = 'start';
    else if (raw === '<->') o.arrow = 'both';
    else if (raw === 'dashed') o.dashed = true;
    else if (raw === 'dotted') o.dotted = true;
    else if (raw === 'above' || raw === 'below' || raw === 'left' || raw === 'right')
      o.anchor = raw;
    else if (/^fill=[\w!.]+!20$/.test(raw)) {
      o.fill = true;
      o.color = raw.slice(5, -3);
    } else if (/^[a-z][\w!.]*$/.test(raw) && !raw.includes('=')) o.color = raw;
    else return null;
  }
  return o;
}

function parseStatement(line: string): ShapeData | null {
  let m: RegExpExecArray | null;
  if ((m = re.point.exec(line))) {
    return { kind: 'point', at: pt(m[2], m[3]), label: m[4] ?? '' };
  }
  if ((m = re.circle.exec(line))) {
    const o = readOpts(m[1]);
    if (!o) return null;
    return { kind: 'circle', c: pt(m[2], m[3]), r: Number(m[4]), fill: o.fill, color: o.color };
  }
  if ((m = re.arc.exec(line))) {
    const o = readOpts(m[1]);
    if (!o) return null;
    const a0 = Number(m[4]);
    const r = Number(m[6]);
    const rad = (a0 * Math.PI) / 180;
    const c = { x: Number(m[2]) - r * Math.cos(rad), y: Number(m[3]) - r * Math.sin(rad) };
    return {
      kind: 'arc',
      c: { x: round(c.x), y: round(c.y) },
      r,
      a0,
      a1: Number(m[5]),
      color: o.color,
    };
  }
  if ((m = re.curve.exec(line))) {
    const o = readOpts(m[1]);
    if (!o) return null;
    return {
      kind: 'curve',
      p0: pt(m[2], m[3]),
      c1: pt(m[4], m[5]),
      c2: pt(m[6], m[7]),
      p3: pt(m[8], m[9]),
      color: o.color,
    };
  }
  if ((m = re.text.exec(line))) {
    const o = readOpts(m[1]);
    if (!o) return null;
    return { kind: 'text', at: pt(m[2], m[3]), text: m[4] ?? '', anchor: o.anchor };
  }
  if ((m = re.poly.exec(line))) {
    const o = readOpts(m[1]);
    if (!o) return null;
    const pts = [...(m[2] ?? '').matchAll(new RegExp(P, 'g'))].map((g) => pt(g[1], g[2]));
    const closed = Boolean(m[3]);
    if (pts.length === 2 && !closed) {
      return {
        kind: 'line',
        from: pts[0]!,
        to: pts[1]!,
        arrow: o.arrow,
        style: o.dashed ? 'dashed' : o.dotted ? 'dotted' : 'solid',
        color: o.color,
      };
    }
    if (o.arrow !== 'none' || o.dashed || o.dotted) return null;
    return { kind: 'polyline', pts, closed, fill: o.fill, color: o.color };
  }
  return null;
}
const round = (v: number): number => Math.round(v * 1000) / 1000;

let counter = 0;
const newId = (): string => `s${++counter}`;
const withId = (d: ShapeData): Shape => ({ ...d, id: newId() }) as Shape;

const sameLines = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((l, i) => l.trim() === b[i]!.trim());

function tryMark(json: string, body: string[]): ShapeData | null {
  try {
    const d = JSON.parse(json) as ShapeData;
    if (d && typeof d === 'object' && needsMark(d) && sameLines(bodyLines(d), body)) return d;
  } catch {
    /* comentário alterado ou expressão inválida: cai no raw */
  }
  return null;
}

export interface ParsedFigure {
  shapes: Shape[];
  options: FigureOptions;
}

/** Interpreta o código (um tikzpicture ou só o corpo). */
export function parseTikz(code: string): ParsedFigure {
  let body = code;
  const options: FigureOptions = { scale: 1 };
  const begin = /\\begin\{tikzpicture\}(?:\[([^\]]*)\])?/.exec(code);
  if (begin) {
    const end = code.lastIndexOf('\\end{tikzpicture}');
    body = code.slice(begin.index + begin[0].length, end >= 0 ? end : undefined);
    const sc = /scale=(-?\d*\.?\d+)/.exec(begin[1] ?? '');
    if (sc) options.scale = Number(sc[1]);
  }
  const lines = body.split('\n').map((l) => l.trim());
  const shapes: Shape[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line) continue;
    const block = new RegExp(`^${MARK}begin (.*)$`).exec(line);
    if (block) {
      const end = lines.indexOf(`${MARK}end`, i + 1);
      if (end > i) {
        const d = tryMark(block[1]!, lines.slice(i + 1, end));
        if (d) {
          shapes.push(withId(d));
          i = end;
          continue;
        }
      }
      continue; // bloco quebrado: o miolo vira raw linha a linha
    }
    if (line === `${MARK}end`) continue;
    const at = line.indexOf(` ${MARK}`);
    if (at > 0) {
      const d = tryMark(line.slice(at + 1 + MARK.length), [line.slice(0, at)]);
      if (d) {
        shapes.push(withId(d));
        continue;
      }
    }
    const plain = at > 0 ? line.slice(0, at) : line;
    const d = parseStatement(plain);
    shapes.push(withId(d ?? { kind: 'raw', code: line }));
  }
  return { shapes, options };
}
