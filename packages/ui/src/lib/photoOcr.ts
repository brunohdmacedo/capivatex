/** OCR local (Tesseract em WebAssembly): a foto nunca sai do aparelho. */
export interface OcrProgress {
  status: string;
  progress: number;
}

const MAX_SIDE = 2400;
const MIN_SIDE = 1400;
/** Fração abaixo da média local que ainda conta como "tinta". */
const INK_RATIO = 0.85;

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Ajusta o tamanho, passa para cinza e binariza com limiar local (compensa sombra e luz desigual). */
function binarize(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const long = Math.max(width, height);
  const scale = long > MAX_SIDE ? MAX_SIDE / long : long < MIN_SIDE ? MIN_SIDE / long : 1;
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = canvasOf(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Não foi possível preparar a imagem.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const px = img.data;
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (px[i * 4]! * 299 + px[i * 4 + 1]! * 587 + px[i * 4 + 2]! * 114) / 1000;
  }
  // Imagem integral: média local em O(1) por pixel.
  const stride = w + 1;
  const integral = new Uint32Array(stride * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x]!;
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1]! + row;
    }
  }
  const half = Math.max(8, Math.round(w / 32));
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(h, y + half + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(w, x + half + 1);
      const sum =
        integral[y1 * stride + x1]! -
        integral[y0 * stride + x1]! -
        integral[y1 * stride + x0]! +
        integral[y0 * stride + x0]!;
      const mean = sum / ((x1 - x0) * (y1 - y0));
      const v = gray[y * w + x]! < mean * INK_RATIO ? 0 : 255;
      const o = (y * w + x) * 4;
      px[o] = px[o + 1] = px[o + 2] = v;
      px[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Falha ao preparar a imagem.'))),
      'image/png',
    ),
  );
}

export async function preparePhoto(bytes: Uint8Array, mime: string): Promise<Blob> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }), {
    imageOrientation: 'from-image',
  });
  try {
    return await binarize(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/** Lado maior da imagem enviada à IA: legível e abaixo do limite de tamanho da API. */
const VISION_SIDE = 1800;
const VISION_JPEG_QUALITY = 0.85;

/** Imagem colorida (JPEG) em base64, para a leitura por IA na nuvem. */
function colorJpeg(source: CanvasImageSource, width: number, height: number): Promise<string> {
  const scale = Math.min(1, VISION_SIDE / Math.max(width, height));
  const canvas = canvasOf(
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale)),
  );
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível preparar a imagem.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => {
        if (!b) return reject(new Error('Falha ao preparar a imagem.'));
        void b.arrayBuffer().then((buf) => {
          let bin = '';
          const u8 = new Uint8Array(buf);
          for (let i = 0; i < u8.length; i += 0x8000) {
            bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
          }
          resolve(btoa(bin));
        }, reject);
      },
      'image/jpeg',
      VISION_JPEG_QUALITY,
    ),
  );
}

export async function preparePhotoColor(bytes: Uint8Array, mime: string): Promise<string> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }), {
    imageOrientation: 'from-image',
  });
  try {
    return await colorJpeg(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/** PDF escaneado (fotos dentro de um PDF): cada página vira uma imagem pronta para o OCR. */
export const MAX_PDF_PAGES = 30;
export async function* pdfPageImages(
  bytes: Uint8Array,
  color = false,
): AsyncGenerator<{ index: number; total: number; blob: Blob; jpeg?: string }> {
  const { GlobalWorkerOptions, getDocument } = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  GlobalWorkerOptions.workerSrc = workerUrl;
  const task = getDocument({ data: bytes.slice() });
  const doc = await task.promise;
  try {
    if (doc.numPages > MAX_PDF_PAGES) {
      throw new Error(
        `O PDF tem ${doc.numPages} páginas; o limite é ${MAX_PDF_PAGES}. Divida o arquivo.`,
      );
    }
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: MAX_SIDE / Math.max(base.width, base.height) });
      const canvas = canvasOf(Math.round(viewport.width), Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Não foi possível renderizar a página do PDF.');
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      page.cleanup();
      yield color
        ? {
            index: i,
            total: doc.numPages,
            blob: new Blob(),
            jpeg: await colorJpeg(canvas, canvas.width, canvas.height),
          }
        : {
            index: i,
            total: doc.numPages,
            blob: await binarize(canvas, canvas.width, canvas.height),
          };
    }
  } finally {
    await task.destroy();
  }
}

export interface OcrEngine {
  recognize(image: Blob): Promise<string>;
  terminate(): Promise<void>;
}

/** Um worker serve a todas as páginas: carregar o motor e o idioma é a parte cara. */
export async function createOcr(
  languages: string,
  onProgress: (p: OcrProgress) => void,
): Promise<OcrEngine> {
  const { createWorker, OEM } = await import('tesseract.js');
  const base = new URL('ocr/', document.baseURI).href;
  const worker = await createWorker(languages, OEM.LSTM_ONLY, {
    workerPath: `${base}worker.min.js`,
    corePath: `${base}core`,
    langPath: `${base}lang`,
    gzip: false,
    logger: (m: { status: string; progress: number }) =>
      onProgress({ status: m.status, progress: m.progress }),
  });
  return {
    recognize: async (image) => (await worker.recognize(image)).data.text,
    terminate: async () => {
      await worker.terminate();
    },
  };
}
