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
