import {
  snippetCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from '@codemirror/autocomplete';
import { EditorState, type Extension } from '@codemirror/state';
import type { ProjectIndex } from 'capivatex-core';

const CITE =
  /\\(?:[A-Za-z]*cite[A-Za-z]*|nocite|parencite|textcite|autocite)\*?(?:\[[^\]]*\]){0,2}\{([^}]*)$/;
const REF = /\\(?:[A-Za-z]*ref|eqref|autoref|cref|Cref|nameref|vref)\*?\{([^}]*)$/;
const GRAPHICS = /\\includegraphics\*?(?:\[[^\]]*\])?\{([^}]*)$/;
const INPUT = /\\(?:input|include|subfile)\{([^}]*)$/;
const BIB = /\\(?:bibliography|addbibresource)\{([^}]*)$/;
const PACKAGE = /\\(?:usepackage|RequirePackage)(?:\[[^\]]*\])?\{([^}]*)$/;

/** Pacotes mais usados, no estilo da lista do Overleaf. */
export const COMMON_PACKAGES = [
  'amsmath',
  'amssymb',
  'amsthm',
  'babel',
  'biblatex',
  'booktabs',
  'caption',
  'enumitem',
  'fontspec',
  'geometry',
  'graphicx',
  'hyperref',
  'inputenc',
  'fontenc',
  'listings',
  'mathtools',
  'microtype',
  'multirow',
  'natbib',
  'siunitx',
  'subcaption',
  'tikz',
  'pgfplots',
  'xcolor',
  'cleveref',
  'lmodern',
  'float',
  'array',
  'longtable',
  'setspace',
  'url',
  'csquotes',
  'physics',
  'chemfig',
  'algorithm2e',
  'minted',
];

/** Trechos de estrutura: digite `\begin` ou o nome (figure, table…) para inserir completo. */
export const STRUCTURE_SNIPPETS: Completion[] = [
  snippetCompletion(
    '\\begin{figure}[htbp]\n\t\\centering\n\t\\includegraphics[width=${0.8}\\textwidth]{${arquivo}}\n\t\\caption{${legenda}}\n\t\\label{fig:${rotulo}}\n\\end{figure}',
    { label: '\\begin{figure}', detail: 'figura', type: 'keyword', boost: 2 },
  ),
  snippetCompletion(
    '\\begin{table}[htbp]\n\t\\centering\n\t\\caption{${legenda}}\n\t\\label{tab:${rotulo}}\n\t\\begin{tabular}{${lcc}}\n\t\t\\toprule\n\t\t${A} & ${B} & ${C} \\\\\\\\\n\t\t\\midrule\n\t\t${1} & ${2} & ${3} \\\\\\\\\n\t\t\\bottomrule\n\t\\end{tabular}\n\\end{table}',
    { label: '\\begin{table}', detail: 'tabela', type: 'keyword', boost: 2 },
  ),
  snippetCompletion('\\begin{equation}\n\t${}\n\t\\label{eq:${rotulo}}\n\\end{equation}', {
    label: '\\begin{equation}',
    detail: 'equação numerada',
    type: 'keyword',
    boost: 2,
  }),
  snippetCompletion('\\begin{align}\n\t${a} &= ${b} \\\\\\\\\n\t&= ${c}\n\\end{align}', {
    label: '\\begin{align}',
    detail: 'equações alinhadas',
    type: 'keyword',
    boost: 2,
  }),
  snippetCompletion('\\begin{itemize}\n\t\\item ${}\n\\end{itemize}', {
    label: '\\begin{itemize}',
    detail: 'lista',
    type: 'keyword',
    boost: 2,
  }),
  snippetCompletion('\\begin{enumerate}\n\t\\item ${}\n\\end{enumerate}', {
    label: '\\begin{enumerate}',
    detail: 'lista numerada',
    type: 'keyword',
    boost: 2,
  }),
  snippetCompletion('\\begin{theorem}\n\t${}\n\\end{theorem}', {
    label: '\\begin{theorem}',
    detail: 'teorema',
    type: 'keyword',
  }),
  snippetCompletion('\\begin{proof}\n\t${}\n\\end{proof}', {
    label: '\\begin{proof}',
    detail: 'demonstração',
    type: 'keyword',
  }),
  snippetCompletion('\\chapter{${título}}\n\\label{cap:${rotulo}}', {
    label: '\\chapter',
    detail: 'capítulo',
    type: 'keyword',
  }),
  snippetCompletion('\\section{${título}}\n\\label{sec:${rotulo}}', {
    label: '\\section',
    detail: 'seção',
    type: 'keyword',
  }),
  snippetCompletion('\\subsection{${título}}\n\\label{sec:${rotulo}}', {
    label: '\\subsection',
    detail: 'subseção',
    type: 'keyword',
  }),
];

/** Comandos de matemática: só aparecem dentro de fórmulas. */
export const MATH_SNIPPETS: Completion[] = [
  snippetCompletion('\\frac{${num}}{${den}}', {
    label: '\\frac',
    detail: 'fração',
    type: 'function',
  }),
  snippetCompletion('\\sqrt{${}}', { label: '\\sqrt', detail: 'raiz', type: 'function' }),
  snippetCompletion('\\sqrt[${n}]{${}}', {
    label: '\\sqrt[n]',
    detail: 'raiz n-ésima',
    type: 'function',
  }),
  snippetCompletion('\\sum_{${i=1}}^{${n}} ${}', {
    label: '\\sum',
    detail: 'somatório',
    type: 'function',
  }),
  snippetCompletion('\\prod_{${i=1}}^{${n}} ${}', {
    label: '\\prod',
    detail: 'produtório',
    type: 'function',
  }),
  snippetCompletion('\\int_{${a}}^{${b}} ${f(x)} \\, \\mathrm{d}${x}', {
    label: '\\int',
    detail: 'integral definida',
    type: 'function',
  }),
  snippetCompletion('\\oint ${} \\, \\mathrm{d}${l}', {
    label: '\\oint',
    detail: 'integral de linha',
    type: 'function',
  }),
  snippetCompletion('\\lim_{${x} \\to ${0}} ${}', {
    label: '\\lim',
    detail: 'limite',
    type: 'function',
  }),
  snippetCompletion('\\frac{\\partial ${f}}{\\partial ${x}}', {
    label: '\\partial',
    detail: 'derivada parcial',
    type: 'function',
  }),
  snippetCompletion('\\frac{\\mathrm{d}${f}}{\\mathrm{d}${x}}', {
    label: '\\deriv',
    detail: 'derivada',
    type: 'function',
  }),
  snippetCompletion('\\vec{${v}}', { label: '\\vec', detail: 'vetor', type: 'function' }),
  snippetCompletion('\\hat{${}}', { label: '\\hat', detail: 'chapéu', type: 'function' }),
  snippetCompletion('\\bar{${}}', { label: '\\bar', detail: 'barra', type: 'function' }),
  snippetCompletion('\\left( ${} \\right)', {
    label: '\\left(',
    detail: 'parênteses grandes',
    type: 'function',
  }),
  snippetCompletion('\\left[ ${} \\right]', {
    label: '\\left[',
    detail: 'colchetes grandes',
    type: 'function',
  }),
  snippetCompletion('\\left\\{ ${} \\right\\}', {
    label: '\\left\\{',
    detail: 'chaves grandes',
    type: 'function',
  }),
  snippetCompletion('\\begin{pmatrix}\n\t${a} & ${b} \\\\\\\\\n\t${c} & ${d}\n\\end{pmatrix}', {
    label: '\\begin{pmatrix}',
    detail: 'matriz',
    type: 'function',
  }),
  snippetCompletion(
    '\\begin{cases}\n\t${} & \\text{se } ${} \\\\\\\\\n\t${} & \\text{caso contrário}\n\\end{cases}',
    {
      label: '\\begin{cases}',
      detail: 'casos',
      type: 'function',
    },
  ),
  ...[
    'alpha',
    'beta',
    'gamma',
    'delta',
    'epsilon',
    'varepsilon',
    'theta',
    'lambda',
    'mu',
    'nu',
    'pi',
    'rho',
    'sigma',
    'tau',
    'phi',
    'varphi',
    'chi',
    'psi',
    'omega',
    'Gamma',
    'Delta',
    'Theta',
    'Lambda',
    'Pi',
    'Sigma',
    'Phi',
    'Psi',
    'Omega',
    'infty',
    'nabla',
    'hbar',
    'cdot',
    'times',
    'leq',
    'geq',
    'neq',
    'approx',
    'equiv',
    'propto',
    'rightarrow',
    'Rightarrow',
    'leftrightarrow',
    'mathbb{R}',
    'mathbb{N}',
    'mathbb{Z}',
    'mathbb{C}',
    'in',
    'subset',
    'forall',
    'exists',
    'ldots',
    'cdots',
  ].map((name): Completion => ({ label: `\\${name}`, type: 'constant', boost: -1 })),
];

/** Está dentro de uma fórmula? Conta `$`, `\[`, `\(` e ambientes matemáticos abertos antes do cursor. */
export function isInMath(before: string): boolean {
  const text = before.replace(/\\\$/g, '').replace(/(^|[^\\])%.*$/gm, '$1');
  const dollars = (text.match(/\$\$/g)?.length ?? 0) * 2;
  const singles = (text.match(/\$/g)?.length ?? 0) - dollars;
  if (singles % 2 === 1) return true;
  if (((text.match(/\$\$/g)?.length ?? 0) & 1) === 1) return true;
  const opens = (text.match(/\\\[|\\\(/g)?.length ?? 0) - (text.match(/\\\]|\\\)/g)?.length ?? 0);
  if (opens > 0) return true;
  const env =
    /\\(begin|end)\{(equation|align|gather|multline|eqnarray|displaymath|math|flalign)\*?\}/g;
  let depth = 0;
  for (const m of text.matchAll(env)) depth += m[1] === 'begin' ? 1 : -1;
  return depth > 0;
}

/** Valor sendo digitado numa lista separada por vírgulas (`\cite{a,b,` → `b`). */
function lastToken(arg: string): { text: string; offset: number } {
  const comma = arg.lastIndexOf(',');
  const raw = arg.slice(comma + 1);
  const lead = raw.length - raw.trimStart().length;
  return { text: raw.trimStart(), offset: comma + 1 + lead };
}

function listResult(
  context: CompletionContext,
  arg: string,
  options: Completion[],
  multiple: boolean,
): CompletionResult {
  const { offset } = multiple ? lastToken(arg) : { offset: 0 };
  const argStart = context.pos - arg.length;
  return { from: argStart + offset, options, validFor: /^[^,{}]*$/ };
}

/** Fonte de sugestões que depende do projeto: \cite, \ref, \includegraphics, \input, pacotes. */
export function projectSource(getIndex: () => ProjectIndex): CompletionSource {
  return (context) => {
    const line = context.state.doc.lineAt(context.pos);
    const before = line.text.slice(0, context.pos - line.from);
    const index = getIndex();

    const cite = CITE.exec(before);
    if (cite) {
      const options = index.cites.map((c): Completion => ({
        label: c.key,
        type: 'text',
        detail: [c.author?.split(' and ')[0], c.year].filter(Boolean).join(', '),
        info: c.title ? `${c.title}\n(${c.type} em ${c.file})` : `${c.type} em ${c.file}`,
      }));
      return listResult(context, cite[1]!, options, true);
    }
    const ref = REF.exec(before);
    if (ref) {
      const options = index.labels.map((l): Completion => ({
        label: l.name,
        type: 'variable',
        detail: l.file,
      }));
      return listResult(context, ref[1]!, options, /cref|Cref/i.test(before));
    }
    const graphics = GRAPHICS.exec(before);
    if (graphics) {
      return listResult(
        context,
        graphics[1]!,
        index.images.map((p): Completion => ({ label: p, type: 'file' })),
        false,
      );
    }
    const input = INPUT.exec(before);
    if (input) {
      return listResult(
        context,
        input[1]!,
        index.texFiles.map((p): Completion => ({ label: p, type: 'file' })),
        false,
      );
    }
    const bib = BIB.exec(before);
    if (bib) {
      return listResult(
        context,
        bib[1]!,
        index.bibFiles.map((p): Completion => ({ label: p.replace(/\.bib$/i, ''), type: 'file' })),
        true,
      );
    }
    const pkg = PACKAGE.exec(before);
    if (pkg) {
      return listResult(
        context,
        pkg[1]!,
        COMMON_PACKAGES.map((p): Completion => ({ label: p, type: 'namespace' })),
        true,
      );
    }
    return null;
  };
}

/** Comandos e estruturas: `\fra` → \frac (só em fórmulas), `\beg` → blocos prontos. */
export function commandSource(getIndex: () => ProjectIndex): CompletionSource {
  return (context): CompletionResult | null => {
    const word = context.matchBefore(/\\[A-Za-z{[]*$/);
    if (!word || (word.from === word.to && !context.explicit)) return null;
    const before = context.state.sliceDoc(0, word.from);
    const options: Completion[] = [...STRUCTURE_SNIPPETS];
    if (isInMath(before)) options.push(...MATH_SNIPPETS);
    for (const name of getIndex().commands)
      options.push({ label: `\\${name}`, type: 'function', detail: 'seu comando' });
    return { from: word.from, options, validFor: /^\\[A-Za-z{[]*$/ };
  };
}

/** Sugestões do Overleaf: referências, citações, arquivos, pacotes, fórmulas e estruturas. */
export function completionsExtension(getIndex: () => ProjectIndex): Extension {
  return [
    EditorState.languageData.of(() => [{ autocomplete: projectSource(getIndex) }]),
    EditorState.languageData.of(() => [{ autocomplete: commandSource(getIndex) }]),
  ];
}
