import type { PdfRect } from 'capivatex-core';

/** Subconjunto do PageViewport do pdf.js usado na conversão de coordenadas. */
export interface ViewportLike {
  viewBox: number[];
  convertToViewportPoint(x: number, y: number): number[];
  convertToPdfPoint(x: number, y: number): number[];
}

export interface CssBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * SyncTeX usa origem no canto superior esquerdo; o PDF usa o inferior esquerdo.
 * Converte um retângulo SyncTeX (pontos) para pixels CSS dentro da página renderizada.
 */
export function synctexRectToCss(viewport: ViewportLike, rect: PdfRect): CssBox {
  const top = viewport.viewBox[3];
  const [x1, y1] = viewport.convertToViewportPoint(rect.x, top - rect.y);
  const [x2, y2] = viewport.convertToViewportPoint(
    rect.x + rect.width,
    top - (rect.y + rect.height),
  );
  return {
    left: Math.min(x1, x2),
    top: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

/** Converte um clique (pixels CSS relativos à página) para pontos SyncTeX (origem no topo). */
export function cssPointToSynctex(
  viewport: ViewportLike,
  x: number,
  y: number,
): { x: number; y: number } {
  const [px, py] = viewport.convertToPdfPoint(x, y);
  return { x: px, y: viewport.viewBox[3] - py };
}
