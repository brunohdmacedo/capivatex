import { FileText, Minus, MoveHorizontal, Plus, Search } from 'lucide-react';
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  EventBus,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
} from 'pdfjs-dist/web/pdf_viewer.mjs';
import { useEffect, useRef, useState } from 'react';
import type { PdfHighlight } from '../store';
import { useT } from '../context';
import { cssPointToSynctex, synctexRectToCss, type ViewportLike } from '../lib/pdfSync';
import { Button } from './ui/button';

GlobalWorkerOptions.workerSrc = workerUrl;

const MIN_SCALE = 0.25;
const MAX_SCALE = 5;
const ZOOM_STEP = 1.15;
const HIGHLIGHT_MS = 2500;
/** Margem acima do trecho sincronizado ao rolar, em pontos PDF. */
const SCROLL_MARGIN_PT = 60;

interface PageViewLike {
  div: HTMLDivElement;
  viewport: ViewportLike;
}

interface PdfViewerProps {
  data: Uint8Array | null;
  highlight?: PdfHighlight | null;
  onSyncToSource?: (page: number, x: number, y: number) => void;
}

interface Viewer {
  viewer: PDFViewer;
  bus: EventBus;
  links: PDFLinkService;
  find: PDFFindController;
}

export function PdfViewer({ data, highlight, onSyncToSource }: PdfViewerProps) {
  const t = useT();
  const container = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const ctx = useRef<Viewer | null>(null);
  const doc = useRef<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState({ current: 0, total: 0 });
  const [scale, setScale] = useState(1);
  const [query, setQuery] = useState('');

  // Cria o visualizador uma única vez.
  useEffect(() => {
    if (!container.current || !inner.current) return;
    const bus = new EventBus();
    const links = new PDFLinkService({ eventBus: bus });
    const find = new PDFFindController({ eventBus: bus, linkService: links });
    const viewer = new PDFViewer({
      container: container.current,
      viewer: inner.current,
      eventBus: bus,
      linkService: links,
      findController: find,
    });
    links.setViewer(viewer);
    bus.on('pagechanging', (e: { pageNumber: number }) =>
      setPage((p) => ({ ...p, current: e.pageNumber })),
    );
    bus.on('scalechanging', (e: { scale: number }) => setScale(e.scale));
    ctx.current = { viewer, bus, links, find };
    return () => {
      viewer.setDocument(null as unknown as PDFDocumentProxy);
      links.setDocument(null);
      void doc.current?.loadingTask.destroy();
      doc.current = null;
      ctx.current = null;
    };
  }, []);

  // Carrega cada novo PDF preservando zoom e posição de rolagem.
  useEffect(() => {
    const c = ctx.current;
    if (!c || !data) return;
    let cancelled = false;
    // Restaura zoom/rolagem quando as páginas do novo PDF estiverem prontas.
    const restore = () => {
      c.viewer.currentScaleValue = prevScale;
      if (container.current) container.current.scrollTop = scrollTop;
      c.bus.off('pagesinit', restore);
    };
    const prevScale = c.viewer.currentScaleValue || 'page-width';
    const scrollTop = container.current?.scrollTop ?? 0;
    const task = getDocument({ data: data.slice() });
    task.promise
      .then((pdf) => {
        if (cancelled) return void pdf.loadingTask.destroy();
        const old = doc.current;
        doc.current = pdf;
        c.bus.on('pagesinit', restore);
        c.viewer.setDocument(pdf);
        c.links.setDocument(pdf);
        setPage({ current: 1, total: pdf.numPages });
        void old?.loadingTask.destroy();
      })
      .catch(() => {
        // PDF parcial/corrompido durante compilação com erro: mantém o anterior.
      });
    return () => {
      cancelled = true;
      c.bus.off('pagesinit', restore);
    };
  }, [data]);

  // Código → PDF: rola até o trecho e destaca por alguns segundos.
  useEffect(() => {
    const c = ctx.current;
    if (!c || !highlight || highlight.rects.length === 0) return;
    const [first] = highlight.rects;
    const view = c.viewer.getPageView(first.page - 1) as PageViewLike | undefined;
    if (!view) return;
    const top = view.viewport.viewBox[3];
    c.viewer.scrollPageIntoView({
      pageNumber: first.page,
      destArray: [null, { name: 'XYZ' }, 0, top - first.y + SCROLL_MARGIN_PT, null],
      ignoreDestinationZoom: true,
    });
    const marks = highlight.rects.map((rect) => {
      const box = synctexRectToCss(view.viewport, rect);
      const mark = document.createElement('div');
      mark.className = 'tf-synctex-mark';
      mark.dataset.testid = 'synctex-mark';
      Object.assign(mark.style, {
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      });
      view.div.appendChild(mark);
      return mark;
    });
    const id = setTimeout(() => marks.forEach((m) => m.remove()), HIGHLIGHT_MS);
    return () => {
      clearTimeout(id);
      marks.forEach((m) => m.remove());
    };
  }, [highlight]);

  // PDF → código: duplo clique numa página.
  const onDoubleClick = (e: React.MouseEvent) => {
    const c = ctx.current;
    const pageDiv = (e.target as HTMLElement).closest<HTMLElement>('.page[data-page-number]');
    if (!c || !pageDiv || !onSyncToSource) return;
    const page = Number(pageDiv.dataset.pageNumber);
    const view = c.viewer.getPageView(page - 1) as PageViewLike | undefined;
    if (!view) return;
    const r = pageDiv.getBoundingClientRect();
    const pt = cssPointToSynctex(view.viewport, e.clientX - r.left, e.clientY - r.top);
    window.getSelection()?.removeAllRanges();
    onSyncToSource(page, pt.x, pt.y);
  };

  const zoom = (factor: number) => {
    const v = ctx.current?.viewer;
    if (v) v.currentScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.currentScale * factor));
  };

  const runFind = (again: boolean) => {
    ctx.current?.bus.dispatch('find', {
      source: null,
      type: again ? 'again' : '',
      query,
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious: false,
      matchDiacritics: false,
    });
  };

  return (
    <div className="flex h-full flex-col bg-pdf-bg">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-border bg-panel px-2 text-xs">
        <Button size="icon-sm" onClick={() => zoom(1 / ZOOM_STEP)} aria-label="Zoom -">
          <Minus />
        </Button>
        <span className="w-12 text-center tabular-nums" data-testid="pdf-zoom">
          {Math.round(scale * 100)}%
        </span>
        <Button size="icon-sm" onClick={() => zoom(ZOOM_STEP)} aria-label="Zoom +">
          <Plus />
        </Button>
        <Button
          size="icon-sm"
          title={t('fitWidth')}
          aria-label={t('fitWidth')}
          onClick={() => ctx.current && (ctx.current.viewer.currentScaleValue = 'page-width')}
        >
          <MoveHorizontal />
        </Button>
        <span className="ml-1 tabular-nums text-muted-foreground" data-testid="pdf-pages">
          {page.total > 0 ? `${page.current} / ${page.total}` : ''}
        </span>
        <form
          className="ml-auto flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            runFind(true);
          }}
        >
          <Search className="size-3.5 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onBlur={() => runFind(false)}
            placeholder={t('search')}
            aria-label={t('search')}
            className="h-6 w-28 rounded border border-border bg-background px-1.5 outline-none focus:w-40 focus:ring-1 focus:ring-primary/50 transition-all"
          />
        </form>
      </div>
      <div className="relative flex-1">
        <div
          ref={container}
          className="tf-pdf-container"
          data-testid="pdf-container"
          onDoubleClick={onDoubleClick}
          title={t('pdfDoubleClickHint')}
        >
          <div ref={inner} className="pdfViewer" />
        </div>
        {!data && (
          <div className="absolute inset-0 grid place-items-center text-center text-sm text-muted-foreground">
            <div>
              <FileText className="mx-auto mb-2 size-10 opacity-40" />
              {t('noPdf')}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
