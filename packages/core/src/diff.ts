export type DiffKind = 'same' | 'add' | 'del';

export interface DiffLine {
  kind: DiffKind;
  text: string;
  /** Número da linha (1-based) no texto antigo / novo; ausente quando não existe lá. */
  oldNo?: number;
  newNo?: number;
}

const splitLines = (text: string): string[] =>
  text === '' ? [] : text.replace(/\r\n/g, '\n').split('\n');

/** Diferença linha a linha (algoritmo de Myers, O(ND)); prefixo e sufixo iguais são cortados antes. */
export function diffLines(oldText: string, newText: string): DiffLine[] {
  const a = splitLines(oldText);
  const b = splitLines(newText);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const head: DiffLine[] = a
    .slice(0, start)
    .map((text, i) => ({ kind: 'same', text, oldNo: i + 1, newNo: i + 1 }));
  const middle = myers(a.slice(start, endA), b.slice(start, endB), start);
  const tail: DiffLine[] = a.slice(endA).map((text, i) => ({
    kind: 'same',
    text,
    oldNo: endA + i + 1,
    newNo: endB + i + 1,
  }));
  return [...head, ...middle, ...tail];
}

function myers(a: string[], b: string[], offset: number): DiffLine[] {
  const n = a.length;
  const m = b.length;
  if (n === 0 && m === 0) return [];
  const max = n + m;
  const trace: Int32Array[] = [];
  let v = new Int32Array(2 * max + 2);
  const at = (k: number) => k + max;
  outer: for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[at(k - 1)]! < v[at(k + 1)]!) ? v[at(k + 1)]! : v[at(k - 1)]! + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[at(k)] = x;
      if (x >= n && y >= m) break outer;
    }
  }
  // Reconstrói o caminho de trás para frente.
  const out: DiffLine[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const vd = trace[d]!;
    const k = x - y;
    const prevK = k === -d || (k !== d && vd[at(k - 1)]! < vd[at(k + 1)]!) ? k + 1 : k - 1;
    const prevX = vd[at(prevK)]!;
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      x--;
      y--;
      out.push({ kind: 'same', text: a[x]!, oldNo: offset + x + 1, newNo: offset + y + 1 });
    }
    if (d > 0) {
      if (x === prevX) {
        y--;
        out.push({ kind: 'add', text: b[y]!, newNo: offset + y + 1 });
      } else {
        x--;
        out.push({ kind: 'del', text: a[x]!, oldNo: offset + x + 1 });
      }
    }
  }
  return out.reverse();
}

export interface DiffStats {
  added: number;
  removed: number;
}

export const diffStats = (lines: readonly DiffLine[]): DiffStats => ({
  added: lines.filter((l) => l.kind === 'add').length,
  removed: lines.filter((l) => l.kind === 'del').length,
});

export type DiffHunk = DiffLine | { kind: 'gap'; hidden: number };

/** Mantém só as linhas alteradas e `context` linhas ao redor; o resto vira um "gap". */
export function collapseDiff(lines: readonly DiffLine[], context = 3): DiffHunk[] {
  const keep = new Array<boolean>(lines.length).fill(false);
  lines.forEach((line, i) => {
    if (line.kind === 'same') return;
    for (let j = Math.max(0, i - context); j <= Math.min(lines.length - 1, i + context); j++)
      keep[j] = true;
  });
  const out: DiffHunk[] = [];
  let hidden = 0;
  lines.forEach((line, i) => {
    if (keep[i]) {
      if (hidden) out.push({ kind: 'gap', hidden });
      hidden = 0;
      out.push(line);
    } else hidden++;
  });
  if (hidden) out.push({ kind: 'gap', hidden });
  return out;
}

export type FileChange = 'added' | 'removed' | 'modified';

export interface FileDiff extends DiffStats {
  path: string;
  change: FileChange;
}

/** Arquivos que diferem entre dois conjuntos de textos (`from` → `to`), ordenados por caminho. */
export function compareFiles(
  from: Readonly<Record<string, string>>,
  to: Readonly<Record<string, string>>,
): FileDiff[] {
  const paths = [...new Set([...Object.keys(from), ...Object.keys(to)])].sort();
  const out: FileDiff[] = [];
  for (const path of paths) {
    const before = from[path];
    const after = to[path];
    if (before === after) continue;
    const stats = diffStats(diffLines(before ?? '', after ?? ''));
    out.push({
      path,
      change: before === undefined ? 'added' : after === undefined ? 'removed' : 'modified',
      ...stats,
    });
  }
  return out;
}
