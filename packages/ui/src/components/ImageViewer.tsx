import { Copy, Maximize2, ZoomIn } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  IMAGE_MIME,
  figureEnvironment,
  isLatexNative,
  latexImageName,
  sniffImageFormat,
  type ImageFormat,
} from 'capivatex-core';
import { useApp, useT } from '../context';
import { convertToPng } from '../lib/imageDecode';
import { PdfViewer } from './PdfViewer';

/** Formatos que o navegador desenha direto numa <img>. */
const IMG_DIRECT: readonly ImageFormat[] = [
  'png',
  'jpeg',
  'webp',
  'gif',
  'bmp',
  'avif',
  'ico',
  'svg',
];

type Loaded =
  | { kind: 'pdf'; bytes: Uint8Array; size: number }
  | { kind: 'img'; url: string; format: ImageFormat; size: number; w: number; h: number }
  | { kind: 'error'; message: string };

const sizeLabel = (n: number): string =>
  n < 1024
    ? `${n} B`
    : n < 1048576
      ? `${(n / 1024).toFixed(1)} KB`
      : `${(n / 1048576).toFixed(1)} MB`;

/** Mostra uma figura do projeto (PNG, JPG, WebP, SVG, GIF, BMP, AVIF, TIFF, JPEG XL…) ou um PDF. */
export function ImageViewer({ path }: { path: string }) {
  const t = useT();
  const readProjectFile = useApp((s) => s.readProjectFile);
  // Muda quando o disco é relido (arquivo substituído pelo BrUMaRe): a figura é lida de novo.
  const diskEpoch = useApp((s) => s.diskEpoch);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [fit, setFit] = useState(true);
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    setLoaded(null);
    setFit(true);
    void (async () => {
      try {
        const bytes = await readProjectFile(path);
        const format = sniffImageFormat(bytes, path);
        if (!alive) return;
        if (format === 'pdf') {
          setLoaded({ kind: 'pdf', bytes, size: bytes.length });
          return;
        }
        if (!format || format === 'eps') {
          setLoaded({ kind: 'error', message: tRef.current('binaryFile') });
          return;
        }
        // Formatos que o navegador não desenha direto (JPEG XL, TIFF, HEIC) viram PNG só para mostrar.
        const shown = IMG_DIRECT.includes(format) ? bytes : await convertToPng(bytes, path);
        url = URL.createObjectURL(
          new Blob([shown as BlobPart], {
            type: IMG_DIRECT.includes(format) ? IMAGE_MIME[format] : 'image/png',
          }),
        );
        const dims = await new Promise<{ w: number; h: number }>((resolve) => {
          const probe = new Image();
          probe.onload = () => resolve({ w: probe.naturalWidth, h: probe.naturalHeight });
          probe.onerror = () => resolve({ w: 0, h: 0 });
          probe.src = url!;
        });
        if (alive) setLoaded({ kind: 'img', url, format, size: bytes.length, ...dims });
      } catch (err) {
        if (alive)
          setLoaded({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
      }
    })();
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, readProjectFile, diskEpoch]);

  const header = (info: string) => (
    <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3 text-xs">
      <span className="font-mono">{path}</span>
      <span className="text-muted-foreground">{info}</span>
      <span className="flex-1" />
      {loaded?.kind === 'img' && (
        <>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-accent"
            onClick={() => setFit((f) => !f)}
            title={fit ? t('imageActual') : t('imageFit')}
          >
            {fit ? <ZoomIn className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            {fit ? t('imageActual') : t('imageFit')}
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-accent"
            onClick={() =>
              void navigator.clipboard?.writeText(
                figureEnvironment(latexImageName(path, loaded.format)),
              )
            }
            title={t('imageCopyCode')}
          >
            <Copy className="size-3.5" />
            {t('imageCopyCode')}
          </button>
        </>
      )}
    </div>
  );

  if (!loaded)
    return (
      <div className="grid h-full place-items-center bg-panel text-sm text-muted-foreground">
        {t('imageLoading')}
      </div>
    );
  if (loaded.kind === 'error')
    return (
      <div className="flex h-full flex-col bg-panel">
        {header('')}
        <div className="grid flex-1 place-items-center p-6 text-center text-sm text-muted-foreground">
          {loaded.message}
        </div>
      </div>
    );
  if (loaded.kind === 'pdf')
    return (
      <div className="flex h-full flex-col bg-panel">
        {header(`PDF · ${sizeLabel(loaded.size)}`)}
        <div className="min-h-0 flex-1">
          <PdfViewer data={loaded.bytes} />
        </div>
      </div>
    );
  const info = `${loaded.format.toUpperCase()} · ${loaded.w ? `${loaded.w}×${loaded.h} · ` : ''}${sizeLabel(loaded.size)}`;
  return (
    <div className="flex h-full flex-col bg-panel" data-testid="image-viewer">
      {header(info)}
      <div
        className="min-h-0 flex-1 overflow-auto p-4"
        style={{
          backgroundImage:
            'repeating-conic-gradient(rgba(128,128,128,.18) 0% 25%, transparent 0% 50%)',
          backgroundSize: '16px 16px',
        }}
      >
        <img
          src={loaded.url}
          alt={path}
          className={fit ? 'mx-auto max-h-full max-w-full object-contain' : 'mx-auto max-w-none'}
          draggable={false}
        />
      </div>
      {!isLatexNative(loaded.format) && (
        <p className="shrink-0 border-t border-border px-3 py-1.5 text-xs text-muted-foreground">
          {t('imageNote')}
        </p>
      )}
    </div>
  );
}
