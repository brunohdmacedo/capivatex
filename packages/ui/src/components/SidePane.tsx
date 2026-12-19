import { useState } from 'react';
import { cn } from '../lib/cn';
import { FigureGallery } from '../tikz/FigureGallery';
import { useTikzT } from '../tikz/strings';
import { FileTree } from './FileTree';

/** Coluna da esquerda: arquivos do projeto ou galeria de figuras (arrastáveis para o editor). */
export function SidePane() {
  const t = useTikzT();
  const [tab, setTab] = useState<'files' | 'figures'>('files');
  const tabs = [
    { id: 'files' as const, label: t.galleryFiles },
    { id: 'figures' as const, label: t.gallery },
  ];
  return (
    <div className="flex h-full flex-col">
      <div role="tablist" className="flex shrink-0 border-b border-border text-xs">
        {tabs.map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={tab === x.id}
            data-testid={`side-tab-${x.id}`}
            onClick={() => setTab(x.id)}
            className={cn(
              'flex-1 px-2 py-1.5 text-muted-foreground hover:text-foreground',
              tab === x.id && 'border-b-2 border-primary font-semibold text-primary',
            )}
          >
            {x.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">{tab === 'files' ? <FileTree /> : <FigureGallery />}</div>
    </div>
  );
}
