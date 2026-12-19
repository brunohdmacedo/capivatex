import { describe, expect, it } from 'vitest';
import {
  brumareFileName,
  brumareIdForFile,
  definesBrumare,
  findBrumareCitations,
  isBrumareId,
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
          name: 'figuras',
          path: 'figuras',
          kind: 'dir',
          children: [
            {
              name: 'brumare',
              path: 'figuras/brumare',
              kind: 'dir',
              children: [
                { name: 'fig-dos.png', path: 'figuras/brumare/fig-dos.png', kind: 'file' },
              ],
            },
          ],
        },
      ],
    );
    expect(idx.brumareCited).toEqual(['b', 'fig-dos']);
    expect(idx.brumareFiles).toEqual(['fig-dos.png']);
  });
});
