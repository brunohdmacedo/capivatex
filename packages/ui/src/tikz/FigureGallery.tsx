import { Box, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  FIGURE_MIME,
  GALLERY_CATEGORIES,
  galleryInsertion,
  searchGallery,
  type GalleryCategory,
} from 'capivatex-core';
import { useApp } from '../context';
import { cn } from '../lib/cn';
import { useTikzT } from './strings';

/** Galeria de figuras prontas: clique insere no cursor; arrastar leva o código ao ponto solto. */
export function FigureGallery() {
  const t = useTikzT();
  const locale = useApp((s) => s.settings.locale);
  const insert = useApp((s) => s.tikzInsert);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<GalleryCategory | 'all'>('all');
  const items = useMemo(() => searchGallery(query, cat === 'all' ? undefined : cat), [query, cat]);
  const en = locale === 'en';

  return (
    <div className="flex h-full flex-col" data-testid="figure-gallery">
      <div className="relative border-b border-border p-2">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.gallerySearch}
          aria-label={t.gallerySearch}
          data-testid="gallery-search"
          className="h-8 w-full rounded-md border border-border bg-background pl-7 pr-2 text-sm"
        />
      </div>
      <div className="flex flex-wrap gap-1 border-b border-border p-2">
        {[{ id: 'all' as const, pt: t.galleryAll, en: t.galleryAll }, ...GALLERY_CATEGORIES].map(
          (c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCat(c.id)}
              aria-pressed={cat === c.id}
              data-testid={`gallery-cat-${c.id}`}
              className={cn(
                'rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted',
                cat === c.id && 'border-primary bg-primary/15 text-primary',
              )}
            >
              {en ? c.en : c.pt}
            </button>
          ),
        )}
      </div>
      <p className="px-2 pt-2 text-xs text-muted-foreground">{t.galleryHint}</p>
      <ul className="min-h-0 flex-1 space-y-1 overflow-auto p-2">
        {items.length === 0 && (
          <li className="py-4 text-center text-sm text-muted-foreground">{t.galleryEmpty}</li>
        )}
        {items.map((g) => (
          <li key={g.id}>
            <button
              type="button"
              draggable
              data-testid={`gallery-item-${g.id}`}
              onDragStart={(e) => {
                e.dataTransfer.setData(FIGURE_MIME, g.id);
                e.dataTransfer.setData('text/plain', galleryInsertion(g).text);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => {
                const { text, preamble } = galleryInsertion(g);
                insert(text, preamble);
              }}
              className="flex w-full cursor-grab items-center justify-between gap-2 rounded-md border border-border px-2 py-1.5 text-left text-sm hover:bg-muted active:cursor-grabbing"
            >
              <span className="truncate">{en ? g.en : g.pt}</span>
              {g.threeD && (
                <Box className="size-3.5 shrink-0 text-primary" aria-label={t.gallery3d} />
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
