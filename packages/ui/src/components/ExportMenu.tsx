import { Download, ExternalLink, FileArchive, FileText, Link2 } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useApp, useT } from '../context';
import { cn } from '../lib/cn';
import { Button } from './ui/button';
import { OverleafLinkDialog } from './OverleafLinkDialog';

interface Item {
  icon: ComponentType<{ className?: string }>;
  label: string;
  run: () => void;
  testId: string;
  disabled?: boolean;
}

/** Menu "Exportar" da barra: ZIP do projeto e PDF compilado. */
export function ExportMenu() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState<null | 'existing' | 'created'>(null);
  const root = useRef<HTMLDivElement>(null);
  const hasPdf = useApp((s) => s.pdfData !== null);
  const exportZip = useApp((s) => s.exportZip);
  const exportPdf = useApp((s) => s.exportPdf);
  const openInOverleaf = useApp((s) => s.openInOverleaf);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
    };
  }, [open]);

  const items: Item[] = [
    { icon: FileArchive, label: t('exportZip'), run: () => void exportZip(), testId: 'export-zip' },
    {
      icon: FileText,
      label: t('exportPdf'),
      run: () => void exportPdf(),
      testId: 'export-pdf',
      disabled: !hasPdf,
    },
    {
      icon: ExternalLink,
      label: t('openOverleaf'),
      // Cria o projeto no Overleaf e oferece vincular a ele (cola o endereço do projeto criado).
      run: () => void openInOverleaf().then(() => setLinkOpen('created')),
      testId: 'open-overleaf',
    },
    {
      icon: Link2,
      label: t('overleafLinkMenu'),
      run: () => setLinkOpen('existing'),
      testId: 'link-overleaf',
    },
  ];

  return (
    <div ref={root} className="relative">
      <Button
        size="icon"
        onClick={() => setOpen((v) => !v)}
        title={t('exportMenu')}
        aria-label={t('exportMenu')}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="export-menu"
      >
        <Download />
      </Button>
      {open && (
        <ul
          role="menu"
          className="absolute right-0 top-10 z-50 min-w-52 animate-fade-in rounded-lg border border-border bg-panel p-1 text-sm shadow-xl"
        >
          {items.map(({ icon: Icon, label, run, testId, disabled }, i) => (
            <li key={testId} role="none">
              <button
                role="menuitem"
                type="button"
                autoFocus={i === 0}
                disabled={disabled}
                data-testid={testId}
                onClick={() => {
                  setOpen(false);
                  run();
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted focus:bg-muted focus:outline-none',
                  'disabled:pointer-events-none disabled:opacity-50',
                )}
              >
                <Icon className="size-4" />
                {label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <OverleafLinkDialog
        key={linkOpen ?? 'closed'}
        open={linkOpen !== null}
        created={linkOpen === 'created'}
        onClose={() => setLinkOpen(null)}
      />
    </div>
  );
}
