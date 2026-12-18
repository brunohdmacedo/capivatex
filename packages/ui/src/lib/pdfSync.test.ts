import { describe, expect, test } from 'vitest';
import { cssPointToSynctex, synctexRectToCss, type ViewportLike } from './pdfSync';

/** Viewport de página A4 com escala 2 e sem rotação, como o do pdf.js. */
function viewport(scale: number): ViewportLike {
  const viewBox = [0, 0, 595, 842];
  return {
    viewBox,
    convertToViewportPoint: (x, y) => [x * scale, (viewBox[3] - y) * scale],
    convertToPdfPoint: (x, y) => [x / scale, viewBox[3] - y / scale],
  };
}

describe('pdf ↔ synctex coordinates', () => {
  test('a SyncTeX rectangle (top origin) maps to CSS pixels on the page', () => {
    const box = synctexRectToCss(viewport(2), { page: 1, x: 100, y: 200, width: 50, height: 10 });
    expect(box).toEqual({ left: 200, top: 400, width: 100, height: 20 });
  });

  test('a click maps back to SyncTeX points and round-trips', () => {
    const vp = viewport(1.5);
    const box = synctexRectToCss(vp, { page: 1, x: 72, y: 300, width: 10, height: 10 });
    expect(cssPointToSynctex(vp, box.left, box.top)).toEqual({ x: 72, y: 300 });
  });
});
