import { ListTree } from 'lucide-react';
import { useMemo } from 'react';
import { extractOutline } from 'capivatex-core';
import { useApp, useT } from '../context';

/** Estrutura (seções) do arquivo aberto; clicar leva ao ponto no editor. */
export function OutlinePanel() {
  const t = useT();
  const activePath = useApp((s) => s.activePath);
  const content = useApp((s) => (s.activePath ? s.docs[s.activePath]?.content : undefined));
  const jumpTo = useApp((s) => s.jumpTo);
  const items = useMemo(() => (content ? extractOutline(content) : []), [content]);
  if (!activePath || items.length === 0) return null;
  return (
    <section
      className="max-h-[40%] shrink-0 overflow-auto border-t border-border"
      data-testid="outline"
    >
      <h3 className="sticky top-0 flex items-center gap-1 bg-panel px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <ListTree className="size-3" /> {t('outline')}
      </h3>
      <ul className="pb-1 text-xs">
        {items.map((item, i) => (
          <li key={`${item.line}-${i}`}>
            <button
              className="w-full truncate py-0.5 pr-2 text-left hover:bg-muted"
              style={{ paddingLeft: `${8 + item.depth * 10}px` }}
              onClick={() => void jumpTo(activePath, item.line)}
              title={item.title}
              data-testid="outline-item"
            >
              {item.title}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
