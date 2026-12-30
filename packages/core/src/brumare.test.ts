import { describe, expect, it } from 'vitest';
import {
  brumareFileName,
  brumareIdForFile,
  definesBrumare,
  findBrumareCitations,
  isBrumareId,
  isBrumareFigureTex,
  outdatedBrumareDefinition,
  BRUMARE_DEFINITION,
} from './brumare';
import { buildProjectIndex } from './projectIndex';

describe('integração com o BrUMaRe', () => {
  it('acha as citações, ignora comentários e opções', () => {
    const t =
      'a \\brumare{fig-dos} b \\brumare[width=5cm]{bandas_1}\n% \\brumare{comentado}\n\\brumare{../x}';
    expect(findBrumareCitations(t)).toEqual(['fig-dos', 'bandas_1']);
  });
  it('não confunde a definição do comando com uma citação', () => {
    const def = '\\newcommand{\\brumare}[2][width=1cm]{\\includegraphics[#1]{figuras/brumare/#2}}';
    expect(findBrumareCitations(def)).toEqual([]);
    expect(definesBrumare(def)).toBe(true);
    expect(definesBrumare('\\brumare{x}')).toBe(false);
  });
  it('valida nomes e monta o arquivo', () => {
    expect(isBrumareId('fig-dos')).toBe(true);
    expect(isBrumareId('a/b')).toBe(false);
    expect(isBrumareId('')).toBe(false);
    expect(brumareFileName('fig-dos')).toBe('fig-dos.png');
    expect(brumareFileName('x.pdf')).toBe('x.pdf');
  });
  it('liga um arquivo solto à citação', () => {
    expect(brumareIdForFile('fig-dos.png', ['fig-dos'])).toBe('fig-dos');
    expect(brumareIdForFile('outra.png', ['fig-dos'])).toBeNull();
  });
  it('o índice do projeto lista citadas e enviadas', () => {
    const idx = buildProjectIndex(
      [{ path: 'main.tex', content: '\\brumare{fig-dos} \\brumare{b}' }],
      [
        { name: 'main.tex', path: 'main.tex', kind: 'file' },
        {
          name: 'brumare',
          path: 'brumare',
          kind: 'dir',
          children: [
            {
              name: 'figure',
              path: 'brumare/figure',
              kind: 'dir',
              children: [{ name: 'fig-dos.png', path: 'brumare/figure/fig-dos.png', kind: 'file' }],
            },
          ],
        },
      ],
    );
    expect(idx.brumareCited).toEqual(['b', 'fig-dos']);
    expect(idx.brumareFiles).toEqual(['fig-dos.png']);
  });
  it('reconhece definição antiga e valida o .tex da figura', () => {
    const old = '\\newcommand{\\brumare}[2][width=1cm]{\\includegraphics[#1]{figuras/brumare/#2}}';
    expect(outdatedBrumareDefinition(`a\n${old}\nb`)).toBe(old);
    expect(outdatedBrumareDefinition(BRUMARE_DEFINITION)).toBeNull();
    expect(BRUMARE_DEFINITION).toContain('IfFileExists');
    expect(isBrumareFigureTex('\\begin{figure}[htbp]\n  \\centering\n\\end{figure}\n')).toBe(true);
    expect(isBrumareFigureTex('\\input{x}')).toBe(false);
    expect(isBrumareFigureTex('\\begin{figure}x\\end{figure}\\input{/etc/passwd}')).toBe(false);
  });
});

import { ensureBrumareDefinition, BRUMARE_DEFINITION as DEF } from './brumare';

describe('ensureBrumareDefinition', () => {
  const velha =
    '\\newcommand{\\brumare}[2][width=0.9\\linewidth]{\\includegraphics[#1]{figuras/brumare/#2}}';
  it('troca a definição antiga pela atual', () => {
    const r = ensureBrumareDefinition(
      [
        {
          path: 'main.tex',
          content: `\\documentclass{article}\n${velha}\n\\begin{document}\\brumare{a}\\end{document}`,
        },
      ],
      'main.tex',
    );
    expect(r).toHaveLength(1);
    expect(r[0]!.content).toContain('IfFileExists');
    expect(r[0]!.content).not.toContain(velha);
  });
  it('acrescenta a definição quando falta e há citação em outro arquivo', () => {
    const r = ensureBrumareDefinition(
      [
        {
          path: 'main.tex',
          content: '\\documentclass{article}\n\\begin{document}\\input{cap}\\end{document}',
        },
        { path: 'cap.tex', content: 'Veja \\brumare{fig-dos}.' },
      ],
      'main.tex',
    );
    expect(r.map((x) => x.path)).toEqual(['main.tex']);
    expect(r[0]!.content).toContain('\\usepackage{graphicx}');
    expect(r[0]!.content).toContain(DEF);
  });
  it('não mexe quando já está atual ou sem citação', () => {
    const ok = `\\documentclass{article}\n\\usepackage{graphicx}\n${DEF}\n\\begin{document}\\brumare{a}\\end{document}`;
    expect(ensureBrumareDefinition([{ path: 'main.tex', content: ok }], 'main.tex')).toEqual([]);
    const sem = '\\documentclass{article}\n\\begin{document}x\\end{document}';
    expect(ensureBrumareDefinition([{ path: 'main.tex', content: sem }], 'main.tex')).toEqual([]);
  });
});

import {
  BRUMARE_DEFINITION as DEF2,
  brumareFolderFor,
  migrateBrumareTex,
  planBrumareMigration,
} from './brumare';

describe('pastas brumare/figure e brumare/tex', () => {
  it('imagem vai para figure e .tex para tex', () => {
    expect(brumareFolderFor('fig-dos.png')).toBe('brumare/figure');
    expect(brumareFolderFor('fig-dos.JPG')).toBe('brumare/figure');
    expect(brumareFolderFor('fig-dos.pdf')).toBe('brumare/figure');
    expect(brumareFolderFor('fig-dos.tex')).toBe('brumare/tex');
  });
  it('a definição lê o .tex de brumare/tex e a imagem de brumare/figure', () => {
    expect(DEF2).toContain('brumare/tex/#2.tex');
    expect(DEF2).toContain('brumare/figure/#2');
    expect(DEF2).not.toContain('figuras/brumare');
  });
  it('a definição da 1.14 (figuras/brumare) é tratada como antiga', () => {
    const v114 =
      '\\newcommand{\\brumare}[2][width=0.9\\linewidth]{\\IfFileExists{figuras/brumare/#2.tex}{\\input{figuras/brumare/#2.tex}}{\\includegraphics[#1]{figuras/brumare/#2}}}';
    expect(outdatedBrumareDefinition(`\\usepackage{graphicx}\n${v114}\n`)).toBe(v114);
    expect(outdatedBrumareDefinition(`${DEF2}\n`)).toBeNull();
  });
  it('planeja a migração de figuras/brumare sem sobrescrever o que já existe', () => {
    const moves = planBrumareMigration([
      'main.tex',
      'figuras/brumare/a.png',
      'figuras/brumare/a.tex',
      'figuras/brumare/b.png',
      'brumare/figure/b.png',
      'figuras/brumare/sub/x.png',
      'figuras/outra.png',
    ]);
    expect(moves).toEqual([
      { from: 'figuras/brumare/a.png', to: 'brumare/figure/a.png', rewriteTex: false },
      { from: 'figuras/brumare/a.tex', to: 'brumare/tex/a.tex', rewriteTex: true },
    ]);
  });
  it('o .tex migrado lê a imagem de brumare/figure', () => {
    const antigo = '\\begin{figure}\n\\includegraphics{figuras/brumare/a.png}\n\\end{figure}';
    expect(migrateBrumareTex(antigo)).toContain('{brumare/figure/a.png}');
  });
});
