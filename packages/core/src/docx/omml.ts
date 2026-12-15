import { attr, first, isNode, kids, textOf, type XNode } from './xml';

/** Equações do Word (OMML) → LaTeX. Cobre o que aparece no dia a dia; o resto cai para o texto. */
const SYMBOLS: Record<string, string> = {
  α: '\\alpha',
  β: '\\beta',
  γ: '\\gamma',
  δ: '\\delta',
  ε: '\\epsilon',
  ϵ: '\\epsilon',
  ζ: '\\zeta',
  η: '\\eta',
  θ: '\\theta',
  ϑ: '\\vartheta',
  ι: '\\iota',
  κ: '\\kappa',
  λ: '\\lambda',
  μ: '\\mu',
  ν: '\\nu',
  ξ: '\\xi',
  π: '\\pi',
  ρ: '\\rho',
  σ: '\\sigma',
  τ: '\\tau',
  υ: '\\upsilon',
  φ: '\\phi',
  ϕ: '\\varphi',
  χ: '\\chi',
  ψ: '\\psi',
  ω: '\\omega',
  Γ: '\\Gamma',
  Δ: '\\Delta',
  Θ: '\\Theta',
  Λ: '\\Lambda',
  Ξ: '\\Xi',
  Π: '\\Pi',
  Σ: '\\Sigma',
  Φ: '\\Phi',
  Ψ: '\\Psi',
  Ω: '\\Omega',
  '×': '\\times',
  '÷': '\\div',
  '±': '\\pm',
  '∓': '\\mp',
  '≤': '\\leq',
  '≥': '\\geq',
  '≠': '\\neq',
  '≈': '\\approx',
  '∞': '\\infty',
  '→': '\\to',
  '←': '\\leftarrow',
  '⇒': '\\Rightarrow',
  '⇔': '\\Leftrightarrow',
  '∂': '\\partial',
  '∇': '\\nabla',
  '·': '\\cdot',
  '⋅': '\\cdot',
  '∈': '\\in',
  '∉': '\\notin',
  '⊂': '\\subset',
  '⊆': '\\subseteq',
  '∪': '\\cup',
  '∩': '\\cap',
  '…': '\\ldots',
  '⋯': '\\cdots',
  ℏ: '\\hbar',
  '−': '-',
  '′': "'",
  '°': '^{\\circ}',
  '∝': '\\propto',
  '≡': '\\equiv',
  '∀': '\\forall',
  '∃': '\\exists',
  '∑': '\\sum',
  '∏': '\\prod',
  '∫': '\\int',
  '√': '\\surd',
  '∅': '\\emptyset',
  '⊕': '\\oplus',
  '⊗': '\\otimes',
  '∧': '\\wedge',
  '∨': '\\vee',
  '¬': '\\neg',
  '∼': '\\sim',
  '≪': '\\ll',
  '≫': '\\gg',
  '⟨': '\\langle',
  '⟩': '\\rangle',
  ' ': '~',
  ' ': '\\ ',
};
const MATH_SPECIAL: Record<string, string> = {
  '%': '\\%',
  '&': '\\&',
  '#': '\\#',
  _: '\\_',
  '{': '\\{',
  '}': '\\}',
  $: '\\$',
  '\\': '\\backslash ',
  '~': '\\sim ',
  '^': '\\^{}',
};
const NARY: Record<string, string> = {
  '∑': '\\sum',
  '∏': '\\prod',
  '∫': '\\int',
  '∬': '\\iint',
  '∭': '\\iiint',
  '∮': '\\oint',
  '⋃': '\\bigcup',
  '⋂': '\\bigcap',
};
const FUNCS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'exp',
  'lim',
  'max',
  'min',
  'det',
  'dim',
  'ker',
  'deg',
  'gcd',
  'sup',
  'inf',
]);
const ACCENTS: Record<string, string> = {
  '̂': 'hat',
  '^': 'hat',
  '̃': 'tilde',
  '~': 'tilde',
  '̄': 'bar',
  '¯': 'bar',
  '⃗': 'vec',
  '→': 'vec',
  '̇': 'dot',
  '̈': 'ddot',
};
const DELIMS: Record<string, string> = {
  '(': '(',
  ')': ')',
  '[': '[',
  ']': ']',
  '{': '\\{',
  '}': '\\}',
  '|': '|',
  '‖': '\\|',
  '⟨': '\\langle',
  '⟩': '\\rangle',
  '⌈': '\\lceil',
  '⌉': '\\rceil',
  '⌊': '\\lfloor',
  '⌋': '\\rfloor',
};

const grp = (s: string) => `{${s}}`;

function mathText(s: string): string {
  let out = '';
  for (const ch of s) {
    const sym = SYMBOLS[ch];
    if (sym) out += sym.endsWith('}') || /[a-z]$/i.test(sym) ? `${sym} ` : sym;
    else out += MATH_SPECIAL[ch] ?? ch;
  }
  return out;
}

function arg(n: XNode, name: string): string {
  const child = first(n, name);
  return child ? omml(child).trim() : '';
}

function chr(pr: XNode | undefined, fallback: string): string {
  const v = attr(first(pr, 'm:chr'), 'm:val');
  return v === undefined ? fallback : v;
}

export function omml(n: XNode): string {
  switch (n.name) {
    case 'm:r':
      return mathText(kids(n, 'm:t').map(textOf).join(''));
    case 'm:f':
      return `\\frac${grp(arg(n, 'm:num'))}${grp(arg(n, 'm:den'))}`;
    case 'm:sSup':
      return `${grp(arg(n, 'm:e'))}^${grp(arg(n, 'm:sup'))}`;
    case 'm:sSub':
      return `${grp(arg(n, 'm:e'))}_${grp(arg(n, 'm:sub'))}`;
    case 'm:sSubSup':
      return `${grp(arg(n, 'm:e'))}_${grp(arg(n, 'm:sub'))}^${grp(arg(n, 'm:sup'))}`;
    case 'm:rad': {
      const deg = arg(n, 'm:deg');
      return deg ? `\\sqrt[${deg}]${grp(arg(n, 'm:e'))}` : `\\sqrt${grp(arg(n, 'm:e'))}`;
    }
    case 'm:nary': {
      const pr = first(n, 'm:naryPr');
      const sym = NARY[chr(pr, '∫')] ?? '\\int';
      const hide = (k: string) => attr(first(pr, k), 'm:val') === '1';
      const sub = hide('m:subHide') ? '' : arg(n, 'm:sub');
      const sup = hide('m:supHide') ? '' : arg(n, 'm:sup');
      return `${sym}${sub ? `_${grp(sub)}` : ''}${sup ? `^${grp(sup)}` : ''} ${arg(n, 'm:e')}`;
    }
    case 'm:d': {
      const pr = first(n, 'm:dPr');
      const begin = attr(first(pr, 'm:begChr'), 'm:val');
      const end = attr(first(pr, 'm:endChr'), 'm:val');
      const sep = attr(first(pr, 'm:sepChr'), 'm:val') ?? '|';
      const d = (c: string | undefined, fb: string) => (c === '' ? '.' : (DELIMS[c ?? fb] ?? '.'));
      const parts = kids(n, 'm:e').map((e) => omml(e).trim());
      return `\\left${d(begin, '(')} ${parts.join(` \\middle${d(sep, '|')} `)} \\right${d(end, ')')}`;
    }
    case 'm:func': {
      const name = arg(n, 'm:fName').replace(/[\\{}\s]/g, '');
      const op = FUNCS.has(name) ? `\\${name}` : `\\operatorname${grp(arg(n, 'm:fName'))}`;
      return `${op} ${arg(n, 'm:e')}`;
    }
    case 'm:acc': {
      const accent = ACCENTS[chr(first(n, 'm:accPr'), '̂')] ?? 'hat';
      return `\\${accent}${grp(arg(n, 'm:e'))}`;
    }
    case 'm:bar': {
      const under = attr(first(first(n, 'm:barPr'), 'm:pos'), 'm:val') === 'bot';
      return `\\${under ? 'underline' : 'overline'}${grp(arg(n, 'm:e'))}`;
    }
    case 'm:limLow':
      return `\\underset${grp(arg(n, 'm:lim'))}${grp(arg(n, 'm:e'))}`;
    case 'm:limUpp':
      return `\\overset${grp(arg(n, 'm:lim'))}${grp(arg(n, 'm:e'))}`;
    case 'm:eqArr':
      return `\\begin{aligned}${kids(n, 'm:e')
        .map((e) => omml(e).trim())
        .join(' \\\\ ')}\\end{aligned}`;
    case 'm:m': {
      const rows = kids(n, 'm:mr').map((r) =>
        kids(r, 'm:e')
          .map((e) => omml(e).trim())
          .join(' & '),
      );
      return `\\begin{matrix}${rows.join(' \\\\ ')}\\end{matrix}`;
    }
    default:
      // Propriedades (…Pr) não têm conteúdo; o resto só repassa o que há dentro.
      return n.children.map((c) => (isNode(c) && !/Pr$/.test(c.name) ? omml(c) : '')).join('');
  }
}
