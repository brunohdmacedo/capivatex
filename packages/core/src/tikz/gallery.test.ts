import { describe, expect, it } from 'vitest';
import {
  GALLERY,
  GALLERY_CATEGORIES,
  galleryById,
  galleryInsertion,
  searchGallery,
} from './gallery';
import { missingPreamble } from './generate';

describe('galeria de figuras', () => {
  it('tem ids únicos e todas as categorias preenchidas', () => {
    const ids = GALLERY.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of GALLERY_CATEGORIES) {
      expect(GALLERY.some((g) => g.category === c.id)).toBe(true);
    }
  });

  it('cada figura é um ambiente completo e declara um preâmbulo válido', () => {
    for (const g of GALLERY) {
      expect(g.pt && g.en).toBeTruthy();
      expect(g.code).toMatch(/\\begin\{(tikzpicture|center|axis)\}|\\chemfig/);
      expect(g.preamble.length).toBeGreaterThan(0);
      for (const line of g.preamble)
        expect(line).toMatch(/^\\(usepackage|usetikzlibrary|pgfplotsset)/);
    }
  });

  it('figuras 3D estão marcadas e na categoria 3D', () => {
    const threeD = GALLERY.filter((g) => g.category === 'threeD');
    expect(threeD.length).toBeGreaterThanOrEqual(10);
    expect(threeD.every((g) => g.threeD)).toBe(true);
  });

  it('busca sem acento, em pt e en, e filtra por categoria', () => {
    expect(searchGallery('pendulo').map((g) => g.id)).toContain('pendulum');
    expect(searchGallery('sphere').map((g) => g.id)).toContain('sphere');
    expect(searchGallery('').length).toBe(GALLERY.length);
    expect(searchGallery('', 'chemistry').every((g) => g.category === 'chemistry')).toBe(true);
    expect(searchGallery('zzzzzz')).toEqual([]);
  });

  it('a inserção traz o preâmbulo e some o que o documento já tem', () => {
    const g = galleryById('cube')!;
    const { text, preamble } = galleryInsertion(g);
    expect(text).toContain('\\begin{tikzpicture}');
    expect(missingPreamble('\\usepackage{tikz}\n\\begin{document}', preamble)).not.toContain(
      '\\usepackage{tikz}',
    );
  });
});
