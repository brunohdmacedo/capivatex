import {
  autocompletion,
  snippetCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from '@codemirror/autocomplete';
import type { Extension } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { latexCompletionSource } from 'codemirror-lang-latex';
import {
  BRUMARE_PREAMBLE,
  BRUMARE_DEFINITION,
  definesBrumare,
  outdatedBrumareDefinition,
  missingPreamble,
  type ProjectIndex,
} from 'capivatex-core';

const CITE =
  /\\(?:[A-Za-z]*cite[A-Za-z]*|nocite|parencite|textcite|autocite)\*?(?:\[[^\]]*\]){0,2}\{([^}]*)$/;
const REF = /\\(?:(?!href)[A-Za-z]*ref|eqref|autoref|cref|Cref|nameref|vref)\*?\{([^}]*)$/;
const GRAPHICS = /\\includegraphics\*?(?:\[[^\]]*\])?\{([^}]*)$/;
const INPUT = /\\(?:input|include|subfile)\{([^}]*)$/;
const BIB = /\\(?:bibliography|addbibresource)\{([^}]*)$/;
const BRUMARE_ARG = /\\brumare\s*(?:\[[^\]]*\])?\{([^}]*)$/;
const LABEL_DEF = /\\label\{([^}]*)$/;
const LINK = /\\(?:url|href)\{([^}]*)$/;
const ENV = /\\(begin|end)\{([A-Za-z*]*)$/;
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

/** Ambientes mais comuns, para `\\begin{` e `\\end{`. */
export const COMMON_ENVIRONMENTS = [
  'document',
  'abstract',
  'figure',
  'figure*',
  'table',
  'table*',
  'tabular',
  'center',
  'itemize',
  'enumerate',
  'description',
  'equation',
  'equation*',
  'align',
  'align*',
  'gather',
  'multline',
  'split',
  'cases',
  'matrix',
  'pmatrix',
  'bmatrix',
  'theorem',
  'lemma',
  'proof',
  'definition',
  'corollary',
  'remark',
  'example',
  'quote',
  'verbatim',
  'lstlisting',
  'minipage',
  'tikzpicture',
  'axis',
  'subfigure',
  'algorithm',
  'frame',
  'thebibliography',
];

/** Prefixos de rótulo usuais: `\\label{fig:` etc. */
export const LABEL_PREFIXES: { prefix: string; detail: string }[] = [
  { prefix: 'fig:', detail: 'figura' },
  { prefix: 'eq:', detail: 'equação' },
  { prefix: 'tab:', detail: 'tabela' },
  { prefix: 'sec:', detail: 'seção' },
  { prefix: 'cap:', detail: 'capítulo' },
  { prefix: 'thm:', detail: 'teorema' },
  { prefix: 'lem:', detail: 'lema' },
  { prefix: 'def:', detail: 'definição' },
  { prefix: 'alg:', detail: 'algoritmo' },
  { prefix: 'app:', detail: 'apêndice' },
];

/** Comandos de texto corrido (fora de fórmulas), com os argumentos já marcados. */
export const TEXT_SNIPPETS: Completion[] = [
  snippetCompletion('\\textbf{${}}', { label: '\\textbf', detail: 'negrito', type: 'function' }),
  snippetCompletion('\\textit{${}}', { label: '\\textit', detail: 'itálico', type: 'function' }),
  snippetCompletion('\\emph{${}}', { label: '\\emph', detail: 'ênfase', type: 'function' }),
  snippetCompletion('\\texttt{${}}', {
    label: '\\texttt',
    detail: 'monoespaçado',
    type: 'function',
  }),
  snippetCompletion('\\cite{${chave}}', {
    label: '\\cite',
    detail: 'citação',
    type: 'function',
    boost: 1,
  }),
  snippetCompletion('\\citep{${chave}}', {
    label: '\\citep',
    detail: 'citação (autor, ano)',
    type: 'function',
  }),
  snippetCompletion('\\citet{${chave}}', {
    label: '\\citet',
    detail: 'citação no texto',
    type: 'function',
  }),
  snippetCompletion('\\ref{${rotulo}}', {
    label: '\\ref',
    detail: 'referência cruzada',
    type: 'function',
    boost: 1,
  }),
  snippetCompletion('\\eqref{eq:${rotulo}}', {
    label: '\\eqref',
    detail: 'referência a equação',
    type: 'function',
    boost: 1,
  }),
  snippetCompletion('\\cref{${rotulo}}', {
    label: '\\cref',
    detail: 'referência inteligente',
    type: 'function',
  }),
  snippetCompletion('\\label{${tipo}:${rotulo}}', {
    label: '\\label',
    detail: 'rótulo',
    type: 'function',
  }),
  snippetCompletion('\\caption{${legenda}}', {
    label: '\\caption',
    detail: 'legenda',
    type: 'function',
  }),
  snippetCompletion('\\footnote{${}}', {
    label: '\\footnote',
    detail: 'nota de rodapé',
    type: 'function',
  }),
  snippetCompletion('\\href{${https://}}{${texto}}', {
    label: '\\href',
    detail: 'link com texto',
    type: 'function',
    boost: 1,
  }),
  snippetCompletion('\\url{${https://}}', {
    label: '\\url',
    detail: 'endereço',
    type: 'function',
    boost: 1,
  }),
  snippetCompletion('\\includegraphics[width=${0.8}\\linewidth]{${arquivo}}', {
    label: '\\includegraphics',
    detail: 'imagem',
    type: 'function',
    boost: 1,
  }),
  snippetCompletion('\\input{${arquivo}}', {
    label: '\\input',
    detail: 'incluir arquivo',
    type: 'function',
  }),
  snippetCompletion('\\item ${}', { label: '\\item', detail: 'item de lista', type: 'keyword' }),
  snippetCompletion('\\begin{${ambiente}}\n\t${}\n\\end{${ambiente}}', {
    label: '\\begin',
    detail: 'ambiente',
    type: 'keyword',
  }),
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

/** Ambiente aberto mais recente (ainda sem `\\end`) antes do cursor, ou null. */
export function openEnvironment(before: string): string | null {
  const text = before.replace(/(^|[^\\])%.*$/gm, '$1');
  const stack: string[] = [];
  for (const m of text.matchAll(/\\(begin|end)\{([A-Za-z*]+)\}/g)) {
    if (m[1] === 'begin') stack.push(m[2]!);
    else {
      const i = stack.lastIndexOf(m[2]!);
      if (i >= 0) stack.length = i;
    }
  }
  return stack.at(-1) ?? null;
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
      // \eqref favorece equações; \autoref/\cref aceitam qualquer rótulo.
      const wantsEq = /\\eqref\{[^}]*$/.test(before);
      const options = index.labels.map((l): Completion => ({
        label: l.name,
        type: 'variable',
        detail: l.file,
        boost: wantsEq ? (l.name.startsWith('eq:') ? 5 : -5) : 0,
      }));
      return listResult(context, ref[1]!, options, /cref|Cref/i.test(before));
    }
    const brumare = BRUMARE_ARG.exec(before);
    if (brumare) {
      const sent = new Set(index.brumareFiles.map((f) => f.replace(/\.[^.]+$/, '')));
      const names = [...new Set([...index.brumareCited, ...sent])];
      const options = names.map((n): Completion => ({
        label: n,
        type: 'text',
        detail: sent.has(n) ? 'enviada pelo BrUMaRe' : 'aguardando o BrUMaRe',
        boost: sent.has(n) ? 0 : 1,
      }));
      return listResult(context, brumare[1]!, options, false);
    }
    const labelDef = LABEL_DEF.exec(before);
    if (labelDef) {
      const used = new Set(index.labels.map((l) => l.name));
      const options = LABEL_PREFIXES.filter((p) => !used.has(p.prefix)).map((p): Completion => ({
        label: p.prefix,
        type: 'text',
        detail: p.detail,
        boost: 1,
      }));
      return listResult(context, labelDef[1]!, options, false);
    }
    const link = LINK.exec(before);
    if (link) {
      const options = index.urls.map((u): Completion => ({
        label: u.url,
        type: 'text',
        detail: u.detail,
      }));
      return listResult(context, link[1]!, options, false);
    }
    const env = ENV.exec(before);
    if (env) {
      const names = [...new Set([...index.environments, ...COMMON_ENVIRONMENTS])];
      // `\end{` sugere primeiro o ambiente aberto mais recente que ainda não foi fechado.
      const open =
        env[1] === 'end' ? openEnvironment(context.state.sliceDoc(0, context.pos)) : null;
      const options = names.map((n): Completion => ({
        label: n,
        type: 'keyword',
        boost: n === open ? 99 : 0,
        detail: n === open ? 'aberto' : undefined,
      }));
      return listResult(context, env[2]!, options, false);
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

/** `\\brumare{nome}`: figura do BrUMaRe; ao aceitar, a definição do comando entra no preâmbulo se faltar. */
export function brumareCompletion(doc: string): Completion {
  const base = snippetCompletion('\\brumare{${nome}}', {
    label: '\\brumare',
    detail: 'figura enviada pelo BrUMaRe',
    type: 'function',
    boost: 2,
  });
  const old = outdatedBrumareDefinition(doc);
  if (definesBrumare(doc) && !old) return base;
  const insertSnippet = base.apply as (
    v: EditorView,
    c: Completion,
    from: number,
    to: number,
  ) => void;
  return {
    ...base,
    apply: (view, completion, from, to) => {
      insertSnippet(view, completion, from, to);
      const text = view.state.doc.toString();
      // Definição antiga (só a imagem): troca pela nova, que também usa o .tex enviado pelo BrUMaRe.
      if (old) {
        const at = text.indexOf(old);
        if (at >= 0)
          view.dispatch({ changes: { from: at, to: at + old.length, insert: BRUMARE_DEFINITION } });
        return;
      }
      const missing = missingPreamble(text, BRUMARE_PREAMBLE);
      const begin = text.indexOf('\\begin{document}');
      if (missing.length && begin >= 0)
        view.dispatch({ changes: { from: begin, insert: `${missing.join('\n')}\n` } });
    },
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
    else options.push(...TEXT_SNIPPETS, brumareCompletion(context.state.doc.toString()));
    for (const name of getIndex().commands)
      options.push({ label: `\\${name}`, type: 'function', detail: 'seu comando' });
    return { from: word.from, options, validFor: /^\\[A-Za-z{[]*$/ };
  };
}

/** Sugestões do Overleaf: referências, citações, arquivos, pacotes, fórmulas e estruturas. */
export function completionsExtension(getIndex: () => ProjectIndex): Extension {
  // O módulo de LaTeX já registra `autocompletion({override: [...]})`, e `override` faz o CodeMirror
  // ignorar as fontes do `languageData`: sem isto as sugestões do projeto nunca apareciam. `latex()` é criado com `enableAutocomplete: false` (dois `override` dão conflito) e
  // esta configuração inclui a fonte de LaTeX dele. As fontes são
  // criadas uma única vez porque o CodeMirror as distingue por referência.
  return autocompletion({
    activateOnTyping: true,
    override: [projectSource(getIndex), commandSource(getIndex), latexCompletionSource(true)],
  });
}
