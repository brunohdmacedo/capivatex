export const CHANNEL_URL = 'https://www.youtube.com/@brunohdmacedo';
export const watchUrl = (id: string): string => `https://www.youtube.com/watch?v=${id}`;
export const thumbUrl = (id: string): string => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

export interface Video {
  id: string;
  title: string;
}

/**
 * Vídeos do canal youtube.com/@brunohdmacedo. Para acrescentar um tutorial novo, ponha o
 * código do vídeo (o que vem depois de `v=` no link) e o título no INÍCIO desta lista.
 */
export const VIDEOS: readonly Video[] = [
  {
    id: 'n6OTR70YFhQ',
    title:
      'StudyVlog – Último semestre em Engenharia Física e aluno no mestrado de Física Aplicada',
  },
  {
    id: 'eWG87bmZSnE',
    title: 'StudyVlog – Resumo dos 3 últimos anos de aulas · Engenharia Física UNILA',
  },
  { id: 'vQCH_EKHfWw', title: 'StudyVlog – Resumo de 2022 · 5º semestre (parte 2)' },
  { id: '3epghfN4t2g', title: 'StudyVlog – Resumo de 2022 · 4º semestre (parte 1)' },
  { id: 'ft3COwFGskQ', title: 'StudyVlog – Resumo da semana 12 · 3º semestre' },
  { id: 'Rb-kBhMdcGc', title: 'StudyVlog – Resumo de 2021 · 1º, 2º e 3º semestre' },
  { id: '2z38jK49tb4', title: 'StudyVlog – Resumo da semana 5 · 3º semestre' },
  { id: 'hRnuBVOnKe8', title: 'StudyVlog – Resumo da semana 4 · 3º semestre' },
  { id: 'VQ5YqZ7DSlU', title: 'StudyVlog – Resumo da semana 3 (SIEPE UNILA)' },
  { id: 'BuHEXM6petg', title: 'StudyVlog – Resumo da semana 2 · 3º semestre' },
  { id: 'SzAZCKyUes0', title: 'StudyVlog – Resumo da semana 1 · 3º semestre' },
  { id: 'dBTWFhTk6C8', title: 'StudyVlog – Semana 0.1 · Engenharia Física da UNILA' },
];

export interface Lesson {
  id: string;
  pt: { title: string; text: string };
  en: { title: string; text: string };
  /** Exemplo pronto para copiar ou inserir no documento. */
  snippet: string;
  /** Pacote necessário no preâmbulo, se houver. */
  preamble?: string[];
}

export const LESSONS: readonly Lesson[] = [
  {
    id: 'structure',
    pt: {
      title: '1. Estrutura de um documento',
      text: 'Todo documento tem um preâmbulo (classe e pacotes) e um corpo entre \\begin{document} e \\end{document}. Compile com Ctrl+Enter.',
    },
    en: {
      title: '1. Document structure',
      text: 'Every document has a preamble (class and packages) and a body between \\begin{document} and \\end{document}. Compile with Ctrl+Enter.',
    },
    snippet:
      '\\documentclass[12pt,a4paper]{article}\n\\usepackage[utf8]{inputenc}\n\\usepackage[brazilian]{babel}\n\n\\title{Meu artigo}\n\\author{Seu nome}\n\\date{\\today}\n\n\\begin{document}\n\\maketitle\nOlá, mundo!\n\\end{document}',
  },
  {
    id: 'sections',
    pt: {
      title: '2. Seções e parágrafos',
      text: 'Use \\section, \\subsection e \\subsubsection. Uma linha em branco separa parágrafos; o LaTeX numera tudo sozinho.',
    },
    en: {
      title: '2. Sections and paragraphs',
      text: 'Use \\section, \\subsection and \\subsubsection. A blank line separates paragraphs; LaTeX numbers everything for you.',
    },
    snippet:
      '\\section{Introdução}\nPrimeiro parágrafo.\n\nSegundo parágrafo.\n\n\\subsection{Contexto}\nTexto da subseção.',
  },
  {
    id: 'format',
    pt: {
      title: '3. Formatação de texto',
      text: 'Negrito, itálico e sublinhado têm botões na barra acima do editor. \\emph destaca uma ideia e \\footnote cria nota de rodapé.',
    },
    en: {
      title: '3. Text formatting',
      text: 'Bold, italic and underline have buttons above the editor. \\emph stresses an idea and \\footnote makes a footnote.',
    },
    snippet:
      'Texto em \\textbf{negrito}, \\textit{itálico} e \\underline{sublinhado}.\nUma ideia \\emph{importante}.\\footnote{Nota de rodapé.}',
  },
  {
    id: 'lists',
    pt: {
      title: '4. Listas',
      text: 'itemize faz marcadores, enumerate numera automaticamente.',
    },
    en: { title: '4. Lists', text: 'itemize makes bullets, enumerate numbers automatically.' },
    snippet:
      '\\begin{itemize}\n  \\item Primeiro\n  \\item Segundo\n\\end{itemize}\n\n\\begin{enumerate}\n  \\item Passo um\n  \\item Passo dois\n\\end{enumerate}',
  },
  {
    id: 'math',
    pt: {
      title: '5. Matemática',
      text: 'Fórmulas no texto ficam entre $…$; destacadas, em equation (numerada) ou \\[…\\]. Dentro de fórmulas o editor sugere \\frac, \\sum, \\int e letras gregas.',
    },
    en: {
      title: '5. Math',
      text: 'Inline formulas go between $…$; displayed ones use equation (numbered) or \\[…\\]. Inside formulas the editor suggests \\frac, \\sum, \\int and Greek letters.',
    },
    snippet:
      'A energia é $E = mc^2$.\n\n\\begin{equation}\n  \\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}\n  \\label{eq:gauss}\n\\end{equation}\nVeja a Equação~\\ref{eq:gauss}.',
    preamble: ['\\usepackage{amsmath}'],
  },
  {
    id: 'figures',
    pt: {
      title: '6. Figuras',
      text: 'Envie a imagem para o projeto (botão de upload) e use \\includegraphics. O editor sugere os arquivos de imagem.',
    },
    en: {
      title: '6. Figures',
      text: 'Upload the image to the project (upload button) and use \\includegraphics. The editor suggests image files.',
    },
    snippet:
      '\\begin{figure}[h]\n  \\centering\n  \\includegraphics[width=0.6\\textwidth]{imagem.png}\n  \\caption{Legenda da figura.}\n  \\label{fig:exemplo}\n\\end{figure}',
    preamble: ['\\usepackage{graphicx}'],
  },
  {
    id: 'tables',
    pt: {
      title: '7. Tabelas',
      text: 'Colunas em tabular: l (esquerda), c (centro), r (direita). & separa células e \\\\ termina a linha. Use booktabs para linhas elegantes.',
    },
    en: {
      title: '7. Tables',
      text: 'Columns in tabular: l (left), c (center), r (right). & separates cells and \\\\ ends the row. Use booktabs for neat rules.',
    },
    snippet:
      '\\begin{table}[h]\n  \\centering\n  \\begin{tabular}{lcr}\n    \\toprule\n    Nome & Valor & Unidade \\\\\n    \\midrule\n    Massa & 3,14 & kg \\\\\n    \\bottomrule\n  \\end{tabular}\n  \\caption{Medidas.}\n\\end{table}',
    preamble: ['\\usepackage{booktabs}'],
  },
  {
    id: 'bib',
    pt: {
      title: '8. Citações e bibliografia',
      text: 'Guarde as referências num arquivo .bib e cite com \\cite{chave}. Ao digitar \\cite{ o editor lista as chaves do projeto.',
    },
    en: {
      title: '8. Citations and bibliography',
      text: 'Keep references in a .bib file and cite with \\cite{key}. When you type \\cite{ the editor lists the project keys.',
    },
    snippet:
      'Como mostrado por \\cite{knuth1984}.\n\n\\bibliographystyle{plain}\n\\bibliography{refs}',
  },
  {
    id: 'tikz',
    pt: {
      title: '9. Desenhos com TikZ',
      text: 'Clique no botão da caneta (Figuras TikZ) na barra do projeto: desenhe e o código aparece pronto para inserir no documento.',
    },
    en: {
      title: '9. Drawing with TikZ',
      text: 'Click the pen button (TikZ figures) in the project bar: draw and the code appears ready to insert into the document.',
    },
    snippet:
      '\\begin{tikzpicture}\n  \\draw[->] (0,0) -- (3,0) node[right] {$x$};\n  \\draw[->] (0,0) -- (0,2) node[above] {$y$};\n  \\draw[blue] (0,0) circle (1);\n\\end{tikzpicture}',
    preamble: ['\\usepackage{tikz}'],
  },
];
