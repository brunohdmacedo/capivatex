/** Comandos cujo argumento obrigatório não é texto para revisar (chaves, caminhos, nomes de pacotes…). */
const TECHNICAL_ARG_COMMANDS = [
  'cite',
  'citep',
  'citet',
  'citeauthor',
  'citeyear',
  'nocite',
  'parencite',
  'textcite',
  'autocite',
  'ref',
  'eqref',
  'pageref',
  'autoref',
  'cref',
  'Cref',
  'nameref',
  'label',
  'input',
  'include',
  'includegraphics',
  'includeonly',
  'bibliography',
  'bibliographystyle',
  'usepackage',
  'RequirePackage',
  'documentclass',
  'url',
  'href',
  'path',
  'lstinputlisting',
  'addbibresource',
  'graphicspath',
  'newcommand',
  'renewcommand',
  'providecommand',
  'newenvironment',
  'setlength',
  'pagestyle',
  'thispagestyle',
  'hypersetup',
  'geometry',
  'begin',
  'end',
  'color',
  'textcolor',
  'definecolor',
  'newtheorem',
  'newcounter',
  'setcounter',
];

const MATH_ENVS = 'equation|align|gather|multline|eqnarray|math|displaymath|flalign|alignat';

/**
 * Trechos que não são prosa: comentários, matemática, comandos (`\nome`) e argumentos técnicos.
 * O corretor ortográfico ignora esses trechos. Devolve intervalos [from, to) ordenados e sem sobreposição.
 */
export function nonProseRanges(text: string): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  const add = (re: RegExp) => {
    for (const m of text.matchAll(re)) found.push([m.index, m.index + m[0].length]);
  };
  // Comentários (% não precedido de barra) até o fim da linha.
  add(/(?<!\\)%[^\n]*/g);
  // Matemática: ambientes, $$…$$, \[…\], \(…\), $…$.
  add(new RegExp(String.raw`\\begin\{(${MATH_ENVS})\*?\}[\s\S]*?\\end\{\1\*?\}`, 'g'));
  add(/\$\$[\s\S]*?\$\$/g);
  add(/\\\[[\s\S]*?\\\]/g);
  add(/\\\([\s\S]*?\\\)/g);
  add(/(?<!\\)\$(?:\\.|[^$\\])+\$/g);
  // Comandos com argumentos técnicos: \cite[p. 3]{chave}, \usepackage[opts]{pacote}…
  add(
    new RegExp(
      String.raw`\\(?:${TECHNICAL_ARG_COMMANDS.join('|')})(?![A-Za-z@])\*?(?:\[[^\]]*\])*(?:\{[^}]*\})?`,
      'g',
    ),
  );
  // Qualquer outro comando: \nome, \nome*, ou símbolo de controle (\&, \%).
  add(/\\(?:[A-Za-z@]+\*?|[^A-Za-z])/g);
  // URLs soltas.
  add(/https?:\/\/[^\s{}]+/g);
  return mergeRanges(found);
}

function mergeRanges(ranges: Array<[number, number]>): Array<[number, number]> {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: Array<[number, number]> = [];
  for (const [from, to] of sorted) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

export interface MathRange {
  from: number;
  to: number;
  /** Fórmula sem os delimitadores. */
  tex: string;
  display: boolean;
}

/** Fórmulas do texto (inline e em destaque), para pré-visualização. Comentários são ignorados. */
export function mathRanges(text: string): MathRange[] {
  const comments: Array<[number, number]> = [];
  for (const m of text.matchAll(/(?<!\\)%[^\n]*/g)) comments.push([m.index, m.index + m[0].length]);
  const inComment = (at: number) => comments.some(([a, b]) => at >= a && at < b);
  const out: MathRange[] = [];
  const taken: Array<[number, number]> = [];
  const add = (re: RegExp, display: boolean, body: (m: RegExpMatchArray) => string) => {
    for (const m of text.matchAll(re)) {
      const from = m.index;
      const to = from + m[0].length;
      if (inComment(from) || taken.some(([a, b]) => from < b && to > a)) continue;
      taken.push([from, to]);
      const tex = body(m).trim();
      if (tex) out.push({ from, to, tex, display });
    }
  };
  add(
    new RegExp(String.raw`\\begin\{(${MATH_ENVS})(\*?)\}([\s\S]*?)\\end\{\1\2\}`, 'g'),
    true,
    (m) =>
      ['equation', 'math', 'displaymath'].includes(m[1]!)
        ? m[3]!
        : `\\begin{${m[1] === 'align' || m[1] === 'flalign' || m[1] === 'alignat' ? 'aligned' : 'gathered'}}${m[3]!}\\end{${m[1] === 'align' || m[1] === 'flalign' || m[1] === 'alignat' ? 'aligned' : 'gathered'}}`,
  );
  add(/\$\$([\s\S]*?)\$\$/g, true, (m) => m[1]!);
  add(/\\\[([\s\S]*?)\\\]/g, true, (m) => m[1]!);
  add(/\\\(([\s\S]*?)\\\)/g, false, (m) => m[1]!);
  add(/(?<!\\)\$((?:\\.|[^$\\])+)\$/g, false, (m) => m[1]!);
  return out.sort((a, b) => a.from - b.from);
}
