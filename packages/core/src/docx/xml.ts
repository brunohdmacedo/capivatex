/** Leitor de XML mínimo, só para o que há dentro de um .docx (bem formado, sem DTD). */
export interface XNode {
  name: string;
  attrs: Record<string, string>;
  children: Array<XNode | string>;
}

const MAX_DEPTH = 200;
const MAX_NODES = 3_000_000;
const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
const ATTR = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code =
        e[1]?.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function parseXml(src: string): XNode {
  const root: XNode = { name: '#root', attrs: {}, children: [] };
  const stack: XNode[] = [root];
  let nodes = 0;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(src); m; m = TOKEN.exec(src)) {
    const top = stack[stack.length - 1]!;
    if (m[1] !== undefined) {
      top.children.push(m[1]);
    } else if (m[3] !== undefined) {
      if (m[2]) {
        if (stack.length > 1 && top.name === m[3]) stack.pop();
        continue;
      }
      if (++nodes > MAX_NODES) throw new Error('Documento grande demais.');
      const attrs: Record<string, string> = {};
      for (const a of m[4]!.matchAll(ATTR)) attrs[a[1]!] = decodeEntities(a[2] ?? a[3] ?? '');
      const node: XNode = { name: m[3], attrs, children: [] };
      top.children.push(node);
      if (!m[5]) {
        if (stack.length >= MAX_DEPTH) throw new Error('Documento com aninhamento excessivo.');
        stack.push(node);
      }
    } else if (m[6] !== undefined) {
      top.children.push(decodeEntities(m[6]));
    }
  }
  return root;
}

export const isNode = (c: XNode | string | undefined): c is XNode => typeof c === 'object';

/** Filhos que são elementos, opcionalmente só os de um nome. */
export function kids(n: XNode | undefined, name?: string): XNode[] {
  return (n?.children ?? []).filter((c): c is XNode => isNode(c) && (!name || c.name === name));
}

export const first = (n: XNode | undefined, name: string): XNode | undefined => kids(n, name)[0];

export const attr = (n: XNode | undefined, ...names: string[]): string | undefined => {
  for (const name of names) if (n?.attrs[name] !== undefined) return n.attrs[name];
  return undefined;
};

export function textOf(n: XNode): string {
  return n.children.map((c) => (isNode(c) ? textOf(c) : c)).join('');
}

/** Todos os descendentes com um dos nomes (em ordem de documento). */
export function findAll(n: XNode, ...names: string[]): XNode[] {
  const out: XNode[] = [];
  const walk = (x: XNode) => {
    for (const c of x.children) {
      if (!isNode(c)) continue;
      if (names.includes(c.name)) out.push(c);
      walk(c);
    }
  };
  walk(n);
  return out;
}
