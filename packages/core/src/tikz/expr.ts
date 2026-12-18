// Expressões matemáticas digitadas como no papel ("2x+1", "sen(x)", "e^x") →
// função para o desenho + texto equivalente para o pgfmath do TikZ (ângulos em radianos).

type Node =
  | { t: 'num'; v: number }
  | { t: 'var'; name: string }
  | { t: 'neg'; a: Node }
  | { t: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: Node; b: Node }
  | { t: 'call'; fn: string; a: Node };

const FUNCTIONS: Record<string, string> = {
  sen: 'sin',
  sin: 'sin',
  cos: 'cos',
  tan: 'tan',
  tg: 'tan',
  asin: 'asin',
  arcsen: 'asin',
  acos: 'acos',
  arccos: 'acos',
  atan: 'atan',
  arctg: 'atan',
  arctan: 'atan',
  sqrt: 'sqrt',
  raiz: 'sqrt',
  ln: 'ln',
  log: 'log10',
  exp: 'exp',
  abs: 'abs',
};

const JS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sqrt: Math.sqrt,
  ln: Math.log,
  log10: Math.log10,
  exp: Math.exp,
  abs: Math.abs,
};

type Token = { k: 'num' | 'id' | 'op' | 'lp' | 'rp'; s: string };

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  const text = src
    .replace(/,/g, '.')
    .replace(/[×·]/g, '*')
    .replace(/π/g, 'pi')
    .replace(/θ/g, 'theta')
    .replace(/√/g, 'sqrt')
    .replace(/\*\*/g, '^');
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (/\s/.test(c)) i++;
    else if (/[0-9.]/.test(c)) {
      const m = /^\d*\.?\d+(?:[eE][+-]?\d+)?/.exec(text.slice(i));
      if (!m) throw new Error(`Número inválido em "${src}"`);
      out.push({ k: 'num', s: m[0] });
      i += m[0].length;
    } else if (/[a-zA-Z]/.test(c)) {
      const m = /^[a-zA-Z]+/.exec(text.slice(i))![0];
      out.push({ k: 'id', s: m.toLowerCase() });
      i += m.length;
    } else if ('+-*/^'.includes(c)) {
      out.push({ k: 'op', s: c });
      i++;
    } else if (c === '(') {
      out.push({ k: 'lp', s: c });
      i++;
    } else if (c === ')') {
      out.push({ k: 'rp', s: c });
      i++;
    } else throw new Error(`Símbolo "${c}" não é aceito`);
  }
  return out;
}

class Parser {
  private pos = 0;
  constructor(
    private readonly toks: Token[],
    private readonly vars: readonly string[],
  ) {}

  parse(): Node {
    const n = this.sum();
    if (this.pos < this.toks.length) throw new Error(`Sobrou "${this.toks[this.pos]!.s}"`);
    return n;
  }
  private peek(): Token | undefined {
    return this.toks[this.pos];
  }
  private sum(): Node {
    let a = this.term();
    for (let t = this.peek(); t?.k === 'op' && (t.s === '+' || t.s === '-'); t = this.peek()) {
      this.pos++;
      a = { t: 'bin', op: t.s, a, b: this.term() };
    }
    return a;
  }
  private term(): Node {
    let a = this.unary();
    for (;;) {
      const t = this.peek();
      if (t?.k === 'op' && (t.s === '*' || t.s === '/')) {
        this.pos++;
        a = { t: 'bin', op: t.s, a, b: this.unary() };
      } else if (t && (t.k === 'num' || t.k === 'id' || t.k === 'lp')) {
        // Multiplicação implícita: 2x, 2(x+1), x sen(x), (a)(b).
        a = { t: 'bin', op: '*', a, b: this.power() };
      } else return a;
    }
  }
  private unary(): Node {
    const t = this.peek();
    if (t?.k === 'op' && (t.s === '-' || t.s === '+')) {
      this.pos++;
      const a = this.unary();
      return t.s === '-' ? { t: 'neg', a } : a;
    }
    return this.power();
  }
  private power(): Node {
    const base = this.atom();
    const t = this.peek();
    if (t?.k === 'op' && t.s === '^') {
      this.pos++;
      return { t: 'bin', op: '^', a: base, b: this.unary() };
    }
    return base;
  }
  private atom(): Node {
    const t = this.peek();
    if (!t) throw new Error('Expressão incompleta');
    this.pos++;
    if (t.k === 'num') return { t: 'num', v: Number(t.s) };
    if (t.k === 'lp') {
      const n = this.sum();
      if (this.peek()?.k !== 'rp') throw new Error('Falta fechar ")"');
      this.pos++;
      return n;
    }
    if (t.k === 'id') {
      if (t.s === 'pi') return { t: 'num', v: Math.PI };
      if (t.s === 'e') return { t: 'num', v: Math.E };
      const fn = FUNCTIONS[t.s];
      if (fn) {
        const arg = this.peek()?.k === 'lp' ? this.atom() : this.power();
        return { t: 'call', fn, a: arg };
      }
      const alias = t.s === 'theta' ? 't' : t.s;
      if (this.vars.includes(alias)) return { t: 'var', name: alias };
      throw new Error(`"${t.s}" não é conhecido (use ${this.vars.join(', ')})`);
    }
    throw new Error(`Não esperava "${t.s}"`);
  }
}

const num = (v: number): string => String(Number(v.toFixed(6)));

function toPgf(n: Node, varName: (v: string) => string): string {
  switch (n.t) {
    case 'num':
      return n.v < 0 ? `(${num(n.v)})` : num(n.v);
    case 'var':
      return varName(n.name);
    case 'neg':
      return `(-${toPgf(n.a, varName)})`;
    case 'bin':
      return `(${toPgf(n.a, varName)}${n.op}${toPgf(n.b, varName)})`;
    case 'call': {
      const a = toPgf(n.a, varName);
      if (n.fn === 'sin' || n.fn === 'cos' || n.fn === 'tan') return `${n.fn}((${a}) r)`;
      if (n.fn === 'asin' || n.fn === 'acos' || n.fn === 'atan') return `rad(${n.fn}(${a}))`;
      return `${n.fn}(${a})`;
    }
  }
}

function evalNode(n: Node, env: Readonly<Record<string, number>>): number {
  switch (n.t) {
    case 'num':
      return n.v;
    case 'var':
      return env[n.name] ?? NaN;
    case 'neg':
      return -evalNode(n.a, env);
    case 'bin': {
      const a = evalNode(n.a, env);
      const b = evalNode(n.b, env);
      return n.op === '+'
        ? a + b
        : n.op === '-'
          ? a - b
          : n.op === '*'
            ? a * b
            : n.op === '/'
              ? a / b
              : a ** b;
    }
    case 'call':
      return JS[n.fn]!(evalNode(n.a, env));
  }
}

export interface CompiledExpr {
  /** Valor numérico; NaN fora do domínio. */
  eval(env: Readonly<Record<string, number>>): number;
  /** Texto para o pgfmath; `varName("x")` dá o nome da variável no TikZ (ex.: "\\x"). */
  pgf(varName?: (v: string) => string): string;
}

/** Compila a expressão. Lança Error com mensagem em português se for inválida. */
export function compileExpr(src: string, vars: readonly string[] = ['x']): CompiledExpr {
  if (!src.trim()) throw new Error('Digite uma expressão');
  const node = new Parser(tokenize(src), vars).parse();
  return {
    eval: (env) => evalNode(node, env),
    pgf: (varName = (v) => `\\${v}`) => toPgf(node, varName),
  };
}

/** Compila ou devolve a mensagem de erro (para mostrar no formulário). */
export function tryCompile(
  src: string,
  vars: readonly string[] = ['x'],
): { ok: true; expr: CompiledExpr } | { ok: false; error: string } {
  try {
    return { ok: true, expr: compileExpr(src, vars) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Divide [a, b] em trechos contínuos: corta onde a função explode (ex.: tan(x) em π/2). */
export function continuousSegments(
  f: (x: number) => number,
  a: number,
  b: number,
  samples = 400,
): [number, number][] {
  const out: [number, number][] = [];
  const step = (b - a) / samples;
  let start: number | null = null;
  let prev = NaN;
  let last = a;
  const limit = 1e3;
  for (let i = 0; i <= samples; i++) {
    const x = a + i * step;
    const y = f(x);
    const bad = !Number.isFinite(y) || Math.abs(y) > limit;
    const jump =
      !bad &&
      Number.isFinite(prev) &&
      Math.abs(y - prev) > 50 * Math.max(1, Math.abs(prev) / 50) &&
      Math.sign(y) !== Math.sign(prev);
    if (bad || jump) {
      if (start !== null && last > start) out.push([start, last]);
      start = bad ? null : x;
    } else if (start === null) start = x;
    last = x;
    prev = bad ? NaN : y;
  }
  if (start !== null && last > start) out.push([start, last]);
  return out;
}
