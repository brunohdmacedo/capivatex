import type { LogEntry } from './types';

/** Explicação em português e o que fazer para um erro ou aviso do log. */
export interface Suggestion {
  /** Em uma frase: o que está acontecendo. */
  why: string;
  /** Como corrigir. */
  fix: string;
  /** Trecho de código para colar, quando houver. */
  snippet?: string;
}

interface Rule {
  test: RegExp;
  build(m: RegExpExecArray): Suggestion;
}

const RULES: Rule[] = [
  {
    test: /Package babel Error: Unknown option [`']?(brazil(?:ian)?|portuguese|portuges)'?/i,
    build: () => ({
      why: 'O idioma português do babel não está instalado nesta distribuição TeX.',
      fix: 'Instale o pacote babel-portuges (aba Pacotes, ou tlmgr install babel-portuges). Se não puder instalar, use XeLaTeX ou LuaLaTeX com polyglossia: \\usepackage{polyglossia}\\setmainlanguage{portuguese}.',
      snippet: '\\usepackage[brazilian]{babel}',
    }),
  },
  {
    test: /Package babel: Name [`']brazil' is deprecated/i,
    build: () => ({
      why: 'O nome "brazil" é antigo no babel.',
      fix: 'Troque a opção brazil por brazilian em \\usepackage[...]{babel} (e em \\documentclass, se estiver lá).',
      snippet: '\\usepackage[brazilian]{babel}',
    }),
  },
  {
    test: /Package hyperref Warning: Token not allowed in a PDF string/i,
    build: () => ({
      why: 'Há fórmula ou comando dentro de um título (\\section, \\caption…), e o PDF só aceita texto simples nos marcadores.',
      fix: 'Envolva o trecho com \\texorpdfstring{versão em LaTeX}{versão em texto}. O aviso é inofensivo, mas o marcador do PDF fica sem a fórmula.',
      snippet: '\\section{\\texorpdfstring{$\\mathrm{MgH_2}$}{MgH2}}',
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
    build: (m) => ({
      why: `A citação "${m[1]}" não foi encontrada na bibliografia.`,
      fix: 'Confira três coisas: (1) a chave existe no .bib, com exatamente essa grafia; (2) o arquivo .bib está no \\bibliography{...} (ou \\addbibresource) e dentro do projeto; (3) compile duas vezes, pois a bibliografia só aparece depois da segunda rodada.',
      snippet: `@article{${m[1]},\n  author  = {},\n  title   = {},\n  journal = {},\n  year    = {},\n}`,
    }),
  },
  {
    test: /Reference [`']([^']+)' (?:on page \d+ )?undefined/i,
    build: (m) => ({
      why: `O rótulo "${m[1]}" não existe ou o documento ainda não foi compilado de novo depois de criá-lo.`,
      fix: 'Compile mais uma vez. Se o aviso continuar, confira se há um \\label{…} com exatamente esse nome, de preferência logo depois do \\caption da figura ou tabela.',
      snippet: `\\label{${m[1]}}`,
    }),
  },
  {
    test: /Unicode character\s+(\S*)\s*\(U\+([0-9A-F]{4,6})\)/i,
    build: (m) => ({
      why: `O texto tem o caractere invisível U+${m[2]!.toUpperCase()}, que a fonte ou o motor não sabe desenhar (comum ao colar de Word, PDF ou páginas da web).`,
      fix: 'Apague o caractere e digite um espaço normal (ou ~ para espaço sem quebra, \\, para espaço fino). Use Buscar e substituir para trocá-lo no projeto todo.',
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
