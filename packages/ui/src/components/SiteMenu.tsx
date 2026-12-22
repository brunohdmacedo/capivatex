import { ChevronDown, Globe } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useApp, useT } from '../context';
import type { MessageKey } from '../i18n';

const SITE = 'https://brunohdmacedo.tech/';

/** Mesmo menu do site do autor. BrUMaRe abre o programa instalado; o resto abre o site no navegador. */
const ITEMS: { id: string; label: MessageKey | null; name?: string; path: string }[] = [
  { id: 'home', label: 'menuHome', path: '' },
  { id: 'about', label: 'menuAbout', path: 'sobre.html' },
  { id: 'research', label: 'menuResearch', path: 'pesquisa.html' },
  { id: 'brumare', label: null, name: 'BrUMaRe', path: 'brumare/' },
  { id: 'tutorial', label: 'menuTutorial', path: 'brumare/tutorial.html' },
  { id: 'engfisica', label: null, name: 'EngFísica', path: 'engfisica/' },
  { id: 'career', label: 'menuCareer', path: 'trajetoria.html' },
  { id: 'publications', label: 'menuPublications', path: 'producao.html' },
  { id: 'github', label: null, name: 'GitHub', path: 'github.html' },
  { id: 'contact', label: 'menuContact', path: 'contato.html' },
];

export function SiteMenu({ className = '' }: { className?: string }) {
  const t = useT();
  const openExternal = useApp((s) => s.openExternal);
  const openBrumare = useApp((s) => s.openBrumare);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="site-menu"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <Globe className="size-4" />
        {t('siteMenu')}
        <ChevronDown className="size-3.5" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-1 w-48 rounded-md border border-border bg-panel p-1 shadow-lg"
        >
          {ITEMS.map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitem"
              data-testid={`site-menu-${it.id}`}
              className="block w-full rounded px-3 py-1.5 text-left text-sm hover:bg-accent"
              onClick={() => {
                setOpen(false);
                if (it.id === 'brumare') void openBrumare();
                else void openExternal(SITE + it.path);
              }}
            >
              {it.label ? t(it.label) : it.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
