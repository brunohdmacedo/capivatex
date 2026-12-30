// Lê qualquer figura que o CapivaTeX aceita e entrega uma imagem desenhável (canvas ou bitmap).
// PNG, JPEG, WebP, GIF, BMP, AVIF e ICO: decodificador do navegador. SVG: o navegador desenha.
// JPEG XL e TIFF: bibliotecas carregadas só quando aparece um arquivo desses formatos.
import { sniffImageFormat, IMAGE_MIME, type ImageFormat } from 'capivatex-core';

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  close(): void;
}

/** Limite de pixels (≈ 100 megapixels): acima disso o canvas falha ou trava o aparelho. */
const MAX_PIXELS = 100_000_000;
/** Lado maior ao desenhar um SVG (vetor não tem tamanho próprio; este dá nitidez de sobra). */
const SVG_SIDE = 2048;

const canvasOf = (w: number, h: number): HTMLCanvasElement => {
  if (w < 1 || h < 1 || w * h > MAX_PIXELS)
    throw new Error(`Imagem grande demais (${w}×${h} pixels).`);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

function fromImageData(img: ImageData): DecodedImage {
  const canvas = canvasOf(img.width, img.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível preparar a imagem.');
  ctx.putImageData(img, 0, 0);
  return { source: canvas, width: canvas.width, height: canvas.height, close() {} };
}

async function decodeSvg(bytes: Uint8Array): Promise<DecodedImage> {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: IMAGE_MIME.svg }));
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode().catch(() => {
      throw new Error('SVG inválido ou com recursos externos que o navegador bloqueia.');
    });
    // Sem width/height no arquivo, alguns navegadores dão 0 (ou 150×150): usa uma base quadrada.
    const nw = img.naturalWidth || SVG_SIDE;
    const nh = img.naturalHeight || SVG_SIDE;
    const k = SVG_SIDE / Math.max(nw, nh);
    const canvas = canvasOf(Math.round(nw * k), Math.round(nh * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível preparar a imagem.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { source: canvas, width: canvas.width, height: canvas.height, close() {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function decodeJxl(bytes: Uint8Array): Promise<DecodedImage> {
  const decode = (await import('@jsquash/jxl/decode')).default;
  const img = await decode(bytes.slice().buffer as ArrayBuffer);
  if (!img) throw new Error('Não consegui ler o arquivo JPEG XL (.jxl).');
  return fromImageData(img);
}

async function decodeTiff(bytes: Uint8Array): Promise<DecodedImage> {
  const UTIF = (await import('utif')).default;
  const buf = bytes.slice().buffer as ArrayBuffer;
  const pages = UTIF.decode(buf);
  const first = pages[0];
  if (!first) throw new Error('Não consegui ler o arquivo TIFF.');
  UTIF.decodeImage(buf, first);
  const rgba = new Uint8ClampedArray(UTIF.toRGBA8(first));
  return fromImageData(new ImageData(rgba, first.width, first.height));
}

async function decodeNative(bytes: Uint8Array, format: ImageFormat): Promise<DecodedImage> {
  try {
    const bitmap = await createImageBitmap(
      new Blob([bytes as BlobPart], { type: IMAGE_MIME[format] }),
      { imageOrientation: 'from-image' },
    );
    if (bitmap.width * bitmap.height > MAX_PIXELS) {
      bitmap.close();
      throw new Error(`Imagem grande demais (${bitmap.width}×${bitmap.height} pixels).`);
    }
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    };
  } catch (err) {
    if (format === 'heic')
      throw new Error(
        'Este navegador não lê HEIC/HEIF. Exporte a foto como JPG ou PNG (no iPhone: Ajustes → Câmera → Formatos → Mais compatível).',
      );
    if (err instanceof Error && /grande demais/.test(err.message)) throw err;
    throw new Error(`Não consegui ler a imagem (${format.toUpperCase()}): arquivo corrompido?`);
  }
}

/** Decodifica uma imagem (qualquer formato aceito, exceto PDF/EPS). O formato vem dos bytes. */
export async function decodeImage(bytes: Uint8Array, name = ''): Promise<DecodedImage> {
  const format = sniffImageFormat(bytes, name);
  if (!format) throw new Error('Formato de imagem não reconhecido.');
  if (format === 'pdf') throw new Error('PDF não é uma imagem simples: use a leitura de páginas.');
  if (format === 'eps') throw new Error('EPS não pode ser lido aqui; exporte como PDF ou PNG.');
  if (format === 'svg') return decodeSvg(bytes);
  if (format === 'jxl') return decodeJxl(bytes);
  if (format === 'tiff') return decodeTiff(bytes);
  return decodeNative(bytes, format);
}

/** Converte qualquer imagem aceita em PNG (mantém a transparência). */
export async function convertToPng(bytes: Uint8Array, name = ''): Promise<Uint8Array> {
  const img = await decodeImage(bytes, name);
  try {
    const canvas = canvasOf(img.width, img.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível preparar a imagem.');
    ctx.drawImage(img.source, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Falha ao gerar o PNG.'))),
        'image/png',
      ),
    );
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    img.close();
  }
}
