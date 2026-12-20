import type { LogEntry } from './types';

/** Correção que o app aplica com um clique. */
export type FixAction =
  /** Troca, no arquivo do erro (ou no principal), todas as ocorrências de `pattern`. */
  | { kind: 'replaceAll'; label: string; pattern: string; flags?: string; replacement: string }
  /** Põe cada `$…$` de um título em \texorpdfstring{$…$}{texto}, na linha do aviso. */
  | { kind: 'texorpdf'; label: string }
  /** Acrescenta linhas ao preâmbulo se ainda não estiverem lá. */
  | { kind: 'addPreamble'; label: string; lines: string[] }
  /** Acrescenta uma entrada ao primeiro .bib do projeto (ou cria references.bib). */
  | { kind: 'appendBib'; label: string; entry: string; key: string }
  /** Instala um pacote TeX e compila de novo. */
  | { kind: 'install'; label: string; id: string }
  /** Só compila de novo. */
  | { kind: 'recompile'; label: string };

/** Explicação em português e o que fazer para um erro ou aviso do log. */
export interface Suggestion {
  /** Em uma frase: o que está acontecendo. */
  why: string;
  /** Como corrigir. */
  fix: string;
  /** Trecho de código para colar, quando houver. */
  snippet?: string;
  /** Correções que o botão "Corrigir" aplica. */
  fixes?: FixAction[];
}

interface Rule {
  test: RegExp;
  build(m: RegExpExecArray): Suggestion;
}

const BRAZIL_TO_BRAZILIAN: FixAction = {
  kind: 'replaceAll',
  label: 'Trocar brazil por brazilian',
  pattern: '\\bbrazil\\b',
  replacement: 'brazilian',
};

const RULES: Rule[] = [
  {
    test: /Package babel Error: Unknown option [`']?(brazil(?:ian)?|portuguese|portuges)'?/i,
    build: () => ({
      why: 'O idioma português do babel não está instalado nesta distribuição TeX.',
      fix: 'Instale o pacote babel-portuges (aba Pacotes, ou tlmgr install babel-portuges). Se não puder instalar, use XeLaTeX ou LuaLaTeX com polyglossia: \\usepackage{polyglossia}\\setmainlanguage{portuguese}.',
      snippet: '\\usepackage[brazilian]{babel}',
      fixes: [
        { kind: 'install', label: 'Instalar babel-portuges', id: 'babel-portuges' },
        BRAZIL_TO_BRAZILIAN,
      ],
    }),
  },
  {
    test: /Package babel: Name [`']brazil' is deprecated/i,
    build: () => ({
      why: 'O nome "brazil" é antigo no babel.',
      fix: 'Troque a opção brazil por brazilian em \\usepackage[...]{babel} (e em \\documentclass, se estiver lá).',
      snippet: '\\usepackage[brazilian]{babel}',
      fixes: [BRAZIL_TO_BRAZILIAN],
    }),
  },
  {
    test: /Package hyperref Warning: Token not allowed in a PDF string/i,
    build: () => ({
      why: 'Há fórmula ou comando dentro de um título (\\section, \\caption…), e o PDF só aceita texto simples nos marcadores.',
      fix: 'Envolva o trecho com \\texorpdfstring{versão em LaTeX}{versão em texto}. O aviso é inofensivo, mas o marcador do PDF fica sem a fórmula.',
      snippet: '\\section{\\texorpdfstring{$\\mathrm{MgH_2}$}{MgH2}}',
      fixes: [{ kind: 'texorpdf', label: 'Envolver com \\texorpdfstring' }],
    }),
  },
  {
    test: /Package epstopdf Warning: Shell escape feature is not enabled/i,
    build: () => ({
      why: 'O documento inclui uma figura .eps, que precisa ser convertida para PDF com um programa externo, e isso está desligado.',
      fix: 'Converta a figura para PDF ou PNG antes de enviar (ou ative o shell-escape nas configurações). Sem figuras .eps o aviso some.',
    }),
  },
  {
    test: /Citation [`']([^']+)' (?:on page \d+ )?undefined/i,
    build: (m) => {
      const entry = `@article{${m[1]},\n  author  = {},\n  title   = {},\n  journal = {},\n  year    = {},\n}`;
      return {
        why: `A citação "${m[1]}" não foi encontrada na bibliografia.`,
        fix: 'Confira três coisas: (1) a chave existe no .bib, com exatamente essa grafia; (2) o arquivo .bib está no \\bibliography{...} (ou \\addbibresource) e dentro do projeto; (3) compile duas vezes, pois a bibliografia só aparece depois da segunda rodada.',
        snippet: entry,
        fixes: [
          { kind: 'appendBib', label: 'Criar entrada no .bib', key: m[1]!, entry },
          { kind: 'recompile', label: 'Compilar de novo' },
        ],
      };
    },
  },
  {
    test: /Reference [`']([^']+)' (?:on page \d+ )?undefined/i,
    build: (m) => ({
      why: `O rótulo "${m[1]}" não existe ou o documento ainda não foi compilado de novo depois de criá-lo.`,
      fix: 'Compile mais uma vez. Se o aviso continuar, confira se há um \\label{…} com exatamente esse nome, de preferência logo depois do \\caption da figura ou tabela.',
      snippet: `\\label{${m[1]}}`,
      fixes: [{ kind: 'recompile', label: 'Compilar de novo' }],
    }),
  },
  {
    test: /Unicode character\s+(\S*)\s*\(U\+([0-9A-F]{4,6})\)/i,
    build: (m) => ({
      why: `O texto tem o caractere invisível U+${m[2]!.toUpperCase()}, que a fonte ou o motor não sabe desenhar (comum ao colar de Word, PDF ou páginas da web).`,
      fix: 'Troque o caractere por um espaço normal (ou ~ para espaço sem quebra, \\, para espaço fino). O botão faz isso no arquivo inteiro.',
      fixes: [
        {
          kind: 'replaceAll',
          label: 'Trocar por espaço normal',
          pattern: `\\u{${m[2]!.toLowerCase()}}`,
          flags: 'gu',
          replacement: ' ',
        },
      ],
    }),
  },
  {
    test: /Undefined control sequence/i,
    build: () => ({
      why: 'Um comando foi usado sem ter sido definido: falta o pacote, ou o nome tem erro de digitação.',
      fix: 'Veja o comando na linha indicada: se for de um pacote, acrescente o \\usepackage{…} no preâmbulo; se for \\brumare, escolha-o no autocompletar para inserir a definição.',
    }),
  },
  {
    test: /File [`']([^']+)' not found/i,
    build: (m) => ({
      why: `O arquivo "${m[1]}" não está no projeto.`,
      fix: 'Confira o nome (maiúsculas importam) e a pasta; em figuras, o caminho é relativo à raiz do projeto, por exemplo figuras/brumare/fig-dos.png. Se for um pacote, instale-o na aba Pacotes.',
    }),
  },
  {
    test: /Missing \$ inserted/i,
    build: () => ({
      why: 'Algo de matemática (_, ^, \\alpha…) apareceu fora de uma fórmula.',
      fix: 'Coloque o trecho entre $…$ ou, se for um sublinhado em texto comum (como nome_de_arquivo), escreva \\_ .',
    }),
  },
  {
    test: /Overfull \\hbox/i,
    build: () => ({
      why: 'Uma linha ficou mais larga que a margem.',
      fix: 'Reescreva a frase, permita quebra em URLs com \\usepackage{xurl}, ou use \\sloppy no parágrafo. Costuma ser só estético.',
      fixes: [{ kind: 'addPreamble', label: 'Adicionar xurl', lines: ['\\usepackage{xurl}'] }],
    }),
  },
];

/** Sugestão para uma entrada do log, ou null quando não há regra. */
export function suggestFor(entry: Pick<LogEntry, 'message' | 'raw'>): Suggestion | null {
  const text = `${entry.message}\n${entry.raw}`;
  for (const rule of RULES) {
    const m = rule.test.exec(text);
    if (m) return rule.build(m);
  }
  return null;
}

/** Versão em texto de uma fórmula, para o marcador do PDF: MgH_2 → MgH2. */
function plainMath(tex: string): string {
  return tex
    .replace(/\\(?:mathrm|text|textrm|mathit|mathbf)\{([^{}]*)\}/g, '$1')
    .replace(/[_^]\{?([^{}\s]*)\}?/g, '$1')
    .replace(/\\[A-Za-z]+/g, '')
    .replace(/[{}]/g, '')
    .trim();
}

const TITLE_LINE = /\\(?:part|chapter|section|subsection|subsubsection|paragraph|title|caption)\b/;

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Aplica uma correção ao texto de um arquivo. Devolve o novo texto, ou null quando não há o que mudar.
 * `line` (1-based) é a linha do erro, usada pelas correções que agem só nela.
 */
export function applyTextFix(text: string, fix: FixAction, line?: number): string | null {
  let next = text;
  if (fix.kind === 'replaceAll') {
    next = text.replace(new RegExp(fix.pattern, fix.flags ?? 'g'), fix.replacement);
  } else if (fix.kind === 'texorpdf') {
    const lines = text.split('\n');
    const at = (line ?? 0) - 1;
    const target = lines[at];
    if (target === undefined || !TITLE_LINE.test(target)) return null;
    lines[at] = target.replace(
      /(\\texorpdfstring\{)?\$([^$]+)\$/g,
      (all: string, wrapped: string | undefined, math: string) =>
        wrapped ? all : `\\texorpdfstring{$${math}$}{${plainMath(math)}}`,
    );
    next = lines.join('\n');
  } else if (fix.kind === 'addPreamble') {
    const missing = fix.lines.filter((l) => !text.includes(l));
    const begin = text.indexOf('\\begin{document}');
    if (!missing.length || begin < 0) return null;
    next = `${text.slice(0, begin)}${missing.join('\n')}\n${text.slice(begin)}`;
  } else if (fix.kind === 'appendBib') {
    if (new RegExp(`@\\w+\\s*\\{\\s*${escapeRegExp(fix.key)}\\s*,`).test(text)) return null;
    next = `${text.replace(/\s*$/, '')}\n\n${fix.entry}\n`;
  } else {
    return null;
  }
  return next === text ? null : next;
}
