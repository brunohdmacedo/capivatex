import {
  Bold,
  Heading,
  Italic,
  List,
  ListOrdered,
  Quote,
  Sigma,
  Underline,
  type LucideIcon,
} from 'lucide-react';
import type { LatexEditorHandle } from 'capivatex-editor';
import type { RefObject } from 'react';
import { useT } from '../context';

type Action = {
  id:
    | 'fmtBold'
    | 'fmtItalic'
    | 'fmtUnderline'
    | 'fmtSection'
    | 'fmtBullets'
    | 'fmtNumbered'
    | 'fmtMath'
    | 'fmtQuote';
  icon: LucideIcon;
  run: (e: LatexEditorHandle) => void;
};

const ACTIONS: Action[] = [
  { id: 'fmtBold', icon: Bold, run: (e) => e.wrap('textbf') },
  { id: 'fmtItalic', icon: Italic, run: (e) => e.wrap('textit') },
  { id: 'fmtUnderline', icon: Underline, run: (e) => e.wrap('underline') },
  { id: 'fmtSection', icon: Heading, run: (e) => e.wrap('section') },
  { id: 'fmtBullets', icon: List, run: (e) => e.wrapEnv('itemize') },
  { id: 'fmtNumbered', icon: ListOrdered, run: (e) => e.wrapEnv('enumerate') },
  { id: 'fmtMath', icon: Sigma, run: (e) => e.insert('$$', 1) },
  { id: 'fmtQuote', icon: Quote, run: (e) => e.wrapEnv('quote') },
];

/** Barra de formatação por cima do código: insere os comandos LaTeX certos. */
export function FormatBar({ editor }: { editor: RefObject<LatexEditorHandle | null> }) {
  const t = useT();
  return (
    <div
      className="flex h-8 shrink-0 items-center gap-0.5 border-b border-border px-2"
      data-testid="format-bar"
    >
      {ACTIONS.map(({ id, icon: Icon, run }) => (
        <button
          key={id}
          type="button"
          title={t(id)}
          aria-label={t(id)}
          data-testid={id}
          className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground pointer-coarse:size-9"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.current && run(editor.current)}
        >
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}
