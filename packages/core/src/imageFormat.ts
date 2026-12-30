// Formatos de imagem que o CapivaTeX lê. O formato vem dos primeiros bytes do arquivo (não da extensão),
// porque fotos chegam sem extensão ou com a errada; a extensão só serve de reserva.

export type ImageFormat =
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'gif'
  | 'bmp'
  | 'tiff'
  | 'avif'
  | 'heic'
  | 'jxl'
  | 'svg'
  | 'ico'
  | 'pdf'
  | 'eps';

const EXT_FORMAT: Record<string, ImageFormat> = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  jpe: 'jpeg',
  jfif: 'jpeg',
  webp: 'webp',
  gif: 'gif',
  bmp: 'bmp',
  tif: 'tiff',
  tiff: 'tiff',
  avif: 'avif',
  heic: 'heic',
  heif: 'heic',
  jxl: 'jxl',
  svg: 'svg',
  ico: 'ico',
  pdf: 'pdf',
  eps: 'eps',
};

/** Extensões aceitas (sem o ponto), para o seletor de arquivos e para reconhecer figuras soltas. */
export const IMAGE_EXTENSIONS: readonly string[] = Object.keys(EXT_FORMAT);

/** Valor do atributo `accept` de um seletor de arquivos de imagem (inclui PDF). */
export const IMAGE_ACCEPT = IMAGE_EXTENSIONS.map((e) => `.${e}`).join(',');

/** Formatos que o LaTeX inclui direto com \includegraphics; os outros precisam virar PNG. */
const LATEX_NATIVE: readonly ImageFormat[] = ['png', 'jpeg', 'pdf', 'eps'];

const extOf = (name: string): string => {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
};

/** Formato pela extensão do nome, ou null. */
export const formatFromName = (name: string): ImageFormat | null => EXT_FORMAT[extOf(name)] ?? null;

const startsWith = (b: Uint8Array, sig: readonly number[], at = 0): boolean =>
  b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v);

const ascii = (b: Uint8Array, at: number, len: number): string =>
  String.fromCharCode(...b.subarray(at, at + len));

/** Reconhece o formato pelos bytes iniciais; sem assinatura conhecida, cai na extensão do `name`. */
export function sniffImageFormat(bytes: Uint8Array, name = ''): ImageFormat | null {
  const b = bytes;
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(b, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a') return 'gif';
  if (ascii(b, 0, 2) === 'BM' && b.length > 14) return 'bmp';
  if (startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a]))
    return 'tiff';
  if (startsWith(b, [0x00, 0x00, 0x01, 0x00])) return 'ico';
  if (ascii(b, 0, 5) === '%PDF-') return 'pdf';
  if (ascii(b, 0, 4) === '%!PS' || startsWith(b, [0xc5, 0xd0, 0xd3, 0xc6])) return 'eps';
  // JPEG XL: código puro (FF 0A) ou dentro do contêiner ISOBMFF ("JXL ").
  if (startsWith(b, [0xff, 0x0a])) return 'jxl';
  if (startsWith(b, [0x00, 0x00, 0x00, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a]))
    return 'jxl';
  if (ascii(b, 4, 4) === 'ftyp') {
    const brand = ascii(b, 8, 4);
    if (brand === 'avif' || brand === 'avis') return 'avif';
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) return 'heic';
  }
  const head = new TextDecoder().decode(b.subarray(0, 1024)).replace(/^\uFEFF/, '');
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)?(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head))
    return 'svg';
  return formatFromName(name);
}

/** O LaTeX inclui esse formato direto? */
export const isLatexNative = (f: ImageFormat): boolean => LATEX_NATIVE.includes(f);

/** Nome do arquivo que o LaTeX deve usar: o próprio, ou o `.png` convertido quando o formato não é nativo. */
export function latexImageName(name: string, format: ImageFormat | null): string {
  if (!format || isLatexNative(format)) return name;
  return name.replace(/\.[^./\\]+$/, '') + '.png';
}

/** Tipo MIME de cada formato (para o decodificador do navegador). */
export const IMAGE_MIME: Record<ImageFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tiff: 'image/tiff',
  avif: 'image/avif',
  heic: 'image/heic',
  jxl: 'image/jxl',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  eps: 'application/postscript',
};
