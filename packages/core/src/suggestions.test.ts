import { describe, expect, it } from 'vitest';
import { suggestFor } from './suggestions';

const s = (message: string) => suggestFor({ message, raw: message });

describe('suggestFor', () => {
  it('babel e português', () => {
    expect(s("Package babel Error: Unknown option 'brazilian'.")?.fix).toContain('babel-portuges');
    expect(
      s("Package babel: Name 'brazil' is deprecated. Use 'brazilian' instead.")?.fix,
    ).toContain('brazilian');
  });
  it('citação e referência', () => {
    const c = s("LaTeX Warning: Citation `Abe2019' on page 21 undefined on input line 21.");
    expect(c?.why).toContain('Abe2019');
    expect(c?.snippet).toContain('@article{Abe2019');
    expect(
      s("LaTeX Warning: Reference `tab:x' on page 26 undefined on input line 79.")?.snippet,
    ).toBe('\\label{tab:x}');
  });
  it('unicode e hyperref', () => {
    expect(s('LaTeX Error: Unicode character   (U+202F)')?.why).toContain('U+202F');
    expect(
      s(
        'Package hyperref Warning: Token not allowed in a PDF string (Unicode): removing `math shift`',
      )?.snippet,
    ).toContain('texorpdfstring');
  });
  it('sem regra devolve null', () => {
    expect(s('algo desconhecido')).toBeNull();
  });
});

import { applyTextFix, type FixAction } from './suggestions';

describe('applyTextFix', () => {
  const get = (msg: string, i = 0): FixAction => suggestFor({ message: msg, raw: msg })!.fixes![i]!;
  it('troca brazil por brazilian e U+202F por espaço', () => {
    const f = get("Package babel: Name 'brazil' is deprecated. Use 'brazilian' instead.");
    expect(applyTextFix('\\usepackage[brazil]{babel}', f)).toBe('\\usepackage[brazilian]{babel}');
    expect(applyTextFix('\\usepackage[brazilian]{babel}', f)).toBeNull();
    const u = get('LaTeX Error: Unicode character   (U+202F)');
    expect(applyTextFix('a\u202Fb', u)).toBe('a b');
  });
  it('envolve fórmula de título com \\texorpdfstring', () => {
    const f = get('Package hyperref Warning: Token not allowed in a PDF string (Unicode)');
    const out = applyTextFix('a\n\\section{O $\\mathrm{MgH_2}$ puro}\nb', f, 2)!;
    expect(out).toContain('\\texorpdfstring{$\\mathrm{MgH_2}$}{MgH2}');
    expect(applyTextFix('a\ntexto $x$\n', f, 2)).toBeNull();
  });
  it('cria entrada no .bib sem duplicar, e acrescenta ao preâmbulo', () => {
    const b = get("LaTeX Warning: Citation `Abe2019' on page 2 undefined on input line 3.");
    const out = applyTextFix('@book{x, title={a}}\n', b)!;
    expect(out).toContain('@article{Abe2019,');
    expect(applyTextFix(out, b)).toBeNull();
    const x = get('Overfull \\hbox (3pt too wide) in paragraph at lines 3--4');
    expect(applyTextFix('\\documentclass{article}\n\\begin{document}\n', x)).toBe(
      '\\documentclass{article}\n\\usepackage{xurl}\n\\begin{document}\n',
    );
  });
});
