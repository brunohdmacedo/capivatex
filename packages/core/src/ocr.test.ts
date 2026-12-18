import { unzipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { ocrTextToLatex, ocrToProjectZip } from './ocr';

describe('ocrTextToLatex', () => {
  test('paragraphs, de-hyphenation and escaping', () => {
    const { tex } = ocrTextToLatex(
      'A velocidade media é cal-\nculada em 50% do\ntempo.\n\nSegundo parágrafo & fim.',
    );
    expect(tex).toContain('A velocidade media é calculada em 50\\% do tempo.');
    expect(tex).toContain('Segundo parágrafo \\& fim.');
    expect(tex).toContain('\\begin{document}');
  });

  test('headings: numbered, subsections and ALL CAPS', () => {
    const { tex } = ocrTextToLatex(
      '1. Introdução\n\ntexto aqui.\n\n1.2 Detalhes\n\nmais texto\n\nRESULTADOS',
    );
    expect(tex).toContain('\\section{Introdução}');
    expect(tex).toContain('\\subsection{Detalhes}');
    expect(tex).toContain('\\section{Resultados}');
  });

  test('bullet and numbered lists', () => {
    const { tex } = ocrTextToLatex('- massa\n- aceleração\n\n1) um\n2) dois');
    expect(tex).toContain('\\begin{itemize}\n  \\item massa\n  \\item aceleração\n\\end{itemize}');
    expect(tex).toContain('\\begin{enumerate}\n  \\item um\n  \\item dois\n\\end{enumerate}');
  });

  test('simple equations become flagged display math; prose with "=" does not', () => {
    const { tex, warnings } = ocrTextToLatex(
      'F = m * a\n\nx^2 + 1 = 0\n\nO valor da constante é igual a (a = 3) porque sim',
    );
    expect(tex).toContain('% REVISAR');
    expect(tex).toContain('\\[ F = m \\cdot a \\]');
    expect(tex).toContain('\\[ x^2 + 1 = 0 \\]');
    expect(tex).not.toContain('\\[ O valor');
    expect(warnings.join(' ')).toMatch(/2 possível/);
  });

  test('cleans margin bars and ligatures; empty input warns', () => {
    expect(ocrTextToLatex('| ﬁnal do texto |').tex).toContain('final do texto');
    expect(ocrTextToLatex('  \n ').warnings.join('')).toMatch(/Nenhum texto/);
  });

  test('language adds babel', () => {
    expect(ocrTextToLatex('oi', 'brazilian').tex).toContain('\\usepackage[brazilian]{babel}');
  });
});

describe('ocrToProjectZip', () => {
  test('bundles main.tex and the original photo', () => {
    const { zip } = ocrToProjectZip('Olá', { bytes: new Uint8Array([1, 2, 3]), ext: 'JPG' }, null);
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(['foto-original.jpg', 'main.tex']);
    expect(new TextDecoder().decode(files['main.tex'])).toContain('Olá');
  });
});
