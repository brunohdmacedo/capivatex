import { describe, expect, it } from 'vitest';
import {
  IMAGE_ACCEPT,
  formatFromName,
  isLatexNative,
  latexImageName,
  sniffImageFormat,
} from './imageFormat';

const bytes = (...v: number[]): Uint8Array => new Uint8Array(v);
const text = (s: string): Uint8Array => new TextEncoder().encode(s);
const withAscii = (len: number, at: number, s: string): Uint8Array => {
  const b = new Uint8Array(len);
  b.set(text(s), at);
  return b;
};

describe('sniffImageFormat', () => {
  it('reconhece pelos bytes iniciais', () => {
    expect(sniffImageFormat(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe('png');
    expect(sniffImageFormat(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('jpeg');
    const webp = withAscii(16, 0, 'RIFF');
    webp.set(text('WEBP'), 8);
    expect(sniffImageFormat(webp)).toBe('webp');
    expect(sniffImageFormat(text('GIF89a....'))).toBe('gif');
    expect(sniffImageFormat(bytes(0x49, 0x49, 0x2a, 0x00, 8))).toBe('tiff');
    expect(sniffImageFormat(bytes(0x4d, 0x4d, 0x00, 0x2a, 8))).toBe('tiff');
    expect(sniffImageFormat(text('%PDF-1.7\n'))).toBe('pdf');
    expect(sniffImageFormat(text('%!PS-Adobe-3.0 EPSF-3.0'))).toBe('eps');
  });
  it('reconhece JPEG XL nas duas formas', () => {
    expect(sniffImageFormat(bytes(0xff, 0x0a, 0, 0))).toBe('jxl');
    expect(
      sniffImageFormat(bytes(0, 0, 0, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a)),
    ).toBe('jxl');
  });
  it('separa AVIF de HEIC pela marca do contêiner', () => {
    const f = (brand: string): Uint8Array => {
      const b = withAscii(16, 4, 'ftyp');
      b.set(text(brand), 8);
      return b;
    };
    expect(sniffImageFormat(f('avif'))).toBe('avif');
    expect(sniffImageFormat(f('heic'))).toBe('heic');
  });
  it('reconhece SVG com ou sem declaração XML', () => {
    expect(sniffImageFormat(text('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe('svg');
    expect(sniffImageFormat(text('<?xml version="1.0"?>\n<!-- x -->\n<svg width="1"/>'))).toBe(
      'svg',
    );
    expect(sniffImageFormat(text('<html></html>'))).toBeNull();
  });
  it('o conteúdo vale mais que a extensão; sem assinatura, usa a extensão', () => {
    expect(sniffImageFormat(bytes(0xff, 0xd8, 0xff, 0xe0), 'foto.png')).toBe('jpeg');
    expect(sniffImageFormat(bytes(1, 2, 3), 'figura.TIFF')).toBe('tiff');
    expect(sniffImageFormat(bytes(1, 2, 3), 'arquivo.xyz')).toBeNull();
  });
});

describe('nomes e formatos', () => {
  it('lista as extensões aceitas', () => {
    for (const e of ['png', 'jpg', 'jpeg', 'webp', 'svg', 'pdf', 'jxl', 'gif', 'tif', 'avif'])
      expect(IMAGE_ACCEPT).toContain(`.${e}`);
    expect(formatFromName('a.jfif')).toBe('jpeg');
  });
  it('só PNG, JPEG, PDF e EPS entram direto no LaTeX; o resto vira .png', () => {
    expect(isLatexNative('jpeg')).toBe(true);
    expect(isLatexNative('webp')).toBe(false);
    expect(latexImageName('figuras/foto.webp', 'webp')).toBe('figuras/foto.png');
    expect(latexImageName('mapa.jxl', 'jxl')).toBe('mapa.png');
    expect(latexImageName('grafico.pdf', 'pdf')).toBe('grafico.pdf');
    expect(latexImageName('x.dat', null)).toBe('x.dat');
  });
});
