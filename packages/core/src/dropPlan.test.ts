import { describe, expect, it } from 'vitest';
import { dropKind, dropTarget, figureEnvironment, FIGURES_DIR, snippetForFile } from './dropPlan';

describe('dropPlan', () => {
  it('classifica por extensão', () => {
    expect(dropKind('a.PNG')).toBe('image');
    expect(dropKind('x.pdf')).toBe('image');
    expect(dropKind('cap1.tex')).toBe('tex');
    expect(dropKind('refs.bib')).toBe('bib');
    expect(dropKind('dados.csv')).toBe('other');
    expect(dropKind('semext')).toBe('other');
  });
  it('imagens vão para figuras/, o resto para a raiz', () => {
    expect(dropTarget('a.png').dir).toBe(FIGURES_DIR);
    expect(dropTarget('cap1.tex').dir).toBe('');
    expect(dropTarget('minha foto.png').name).toBe('minha_foto.png');
  });
  it('gera os trechos', () => {
    expect(snippetForFile('figuras/a.png')).toBe(figureEnvironment('figuras/a.png'));
    expect(snippetForFile('figuras/brumare/fig-dos.png')).toBe(
      [
        '\\begin{figure}[htbp]',
        '  \\centering',
        '  \\includegraphics[width=0.9\\linewidth]{figuras/brumare/fig-dos.png}',
        '  \\caption{Título}',
        '  \\label{fig:fig-dos}',
        '  \\par\\footnotesize Fonte: …',
        '\\end{figure}',
      ].join('\n'),
    );
    expect(snippetForFile('./secoes/intro.tex')).toBe('\\input{secoes/intro}');
    expect(snippetForFile('refs.bib')).toBeNull();
  });
  it('monta o ambiente figure com rótulo limpo', () => {
    const t = figureEnvironment('figuras/Meu_Gráfico_1.png');
    expect(t).toContain('\\label{fig:meu-gr-fico-1}');
    expect(t).toContain('{figuras/Meu_Gráfico_1.png}');
  });
});
