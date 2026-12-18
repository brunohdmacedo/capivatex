import {
  ArrowUpRight,
  Circle,
  ClipboardCopy,
  Copy,
  Dot,
  FolderOpen,
  Grid3x3,
  Minus,
  MousePointer2,
  Pentagon,
  Redo2,
  Save,
  Slice,
  Spline,
  Trash2,
  Type,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type KeyboardEvent } from 'react';
import {
  defaultShape,
  generate,
  parseTikz,
  PIECES,
  preambleFor,
  shapeLines,
  stripId,
  type PieceCategory,
  type Shape,
  type ShapeData,
} from 'capivatex-core';
import { useApp } from '../context';
import { cn } from '../lib/cn';
import { Button } from '../components/ui/button';
import { Dialog } from '../components/ui/dialog';
import { TikzCanvas, type Tool } from './TikzCanvas';
import { TikzInspector } from './TikzInspector';
import { useTikzT, type TikzStrings } from './strings';
import { newId, useFigure } from './useFigure';

const TOOLS: { id: Tool; icon: LucideIcon; label: keyof TikzStrings }[] = [
  { id: 'select', icon: MousePointer2, label: 'select' },
  { id: 'point', icon: Dot, label: 'point' },
  { id: 'line', icon: Minus, label: 'line' },
  { id: 'arrow', icon: ArrowUpRight, label: 'arrow' },
  { id: 'circle', icon: Circle, label: 'circle' },
  { id: 'arc', icon: Slice, label: 'arc' },
  { id: 'angle', icon: Slice, label: 'angle' },
  { id: 'curve', icon: Spline, label: 'curve' },
  { id: 'polyline', icon: Pentagon, label: 'polyline' },
  { id: 'text', icon: Type, label: 'text' },
];
const ADDABLE: { kind: 'axes' | 'plot' | 'field'; label: keyof TikzStrings }[] = [
  { kind: 'axes', label: 'axes' },
  { kind: 'plot', label: 'plot' },
  { kind: 'field', label: 'field' },
];
const CATS: PieceCategory[] = ['mechanics', 'circuits', 'feynman'];

function IconButton({
  active,
  label,
  onClick,
  disabled,
  children,
  testId,
}: {
  active?: boolean;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      data-testid={testId}
      onClick={onClick}
      className={cn(
        'grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40',
        active && 'bg-primary/15 text-primary',
      )}
    >
      {children}
    </button>
  );
}

export function TikzDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTikzT();
  const locale = useApp((s) => s.settings.locale);
  const insert = useApp((s) => s.tikzInsert);
  const saveFig = useApp((s) => s.tikzSave);
  const readFig = useApp((s) => s.tikzRead);
  const removeFig = useApp((s) => s.tikzRemove);
  const tree = useApp((s) => s.tree);
  const listLibrary = useApp((s) => s.tikzLibrary);
  const library = useMemo(() => listLibrary(), [tree, listLibrary]);
  const hasProject = useApp((s) => s.project !== null);
  const fig = useFigure();
  const { doc } = fig;
  const [tool, setTool] = useState<Tool>('select');
  const [piece, setPiece] = useState('block');
  const [snap, setSnap] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [name, setName] = useState('figura');
  const [copied, setCopied] = useState(false);

  const code = generate(doc.shapes, doc.options);
  const selected = doc.shapes.find((s) => s.id === selectedId);

  const add = (data: ShapeData): void => {
    const id = newId();
    fig.commit((d) => ({ ...d, shapes: [...d.shapes, { ...data, id } as Shape] }));
    setSelectedId(id);
    if (
      tool !== 'piece' &&
      tool !== 'point' &&
      tool !== 'text' &&
      tool !== 'angle' &&
      tool !== 'curve'
    )
      setTool('select');
  };
  const edit = (id: string, fn: (s: ShapeData) => ShapeData, begin: boolean): void => {
    if (begin) fig.checkpoint();
    fig.live((d) => ({
      ...d,
      shapes: d.shapes.map((s) => (s.id === id ? ({ ...fn(stripId(s)), id } as Shape) : s)),
    }));
  };
  const remove = (): void => {
    if (!selectedId) return;
    fig.commit((d) => ({ ...d, shapes: d.shapes.filter((s) => s.id !== selectedId) }));
    setSelectedId(null);
  };
  const duplicate = (): void => {
    if (!selected) return;
    const id = newId();
    const moved = { ...stripId(selected), id } as Shape;
    fig.commit((d) => ({ ...d, shapes: [...d.shapes, moved] }));
    setSelectedId(id);
  };
  const replaceFrom = (text: string): void => {
    const parsed = parseTikz(text);
    fig.commit(() => ({
      shapes: parsed.shapes.map((s) => ({ ...s, id: newId() }) as Shape),
      options: parsed.options,
    }));
    setSelectedId(null);
  };

  const onKey = (e: KeyboardEvent): void => {
    const inField = (e.target as HTMLElement).closest('input,textarea,select');
    if ((e.ctrlKey || e.metaKey) && !inField) {
      if (e.key === 'z') {
        e.preventDefault();
        e.shiftKey ? fig.redo() : fig.undo();
      } else if (e.key === 'y') {
        e.preventDefault();
        fig.redo();
      }
    } else if (!inField && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      remove();
    }
  };

  const copy = async (): Promise<void> => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // Linhas do código por forma, para acender a da forma selecionada.
  const rows: { text: string; id: string | null }[] = [{ text: code.split('\n')[0]!, id: null }];
  for (const s of doc.shapes)
    for (const line of shapeLines(stripId(s))) rows.push({ text: `  ${line}`, id: s.id });
  rows.push({ text: '\\end{tikzpicture}', id: null });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t.title}
      className="w-[min(97vw,80rem)]"
      testId="tikz-dialog"
    >
      <div className="flex h-[72vh] min-h-[420px] flex-col gap-2" onKeyDown={onKey}>
        <div className="flex flex-wrap items-center gap-1 border-b border-border pb-2">
          {TOOLS.map(({ id, icon: Icon, label }) => (
            <IconButton
              key={id}
              active={tool === id}
              label={String(t[label])}
              testId={`tikz-tool-${id}`}
              onClick={() => setTool(id)}
            >
              <Icon className={cn('size-4', id === 'angle' && 'rotate-45')} />
            </IconButton>
          ))}
          <span className="mx-1 h-5 w-px bg-border" />
          {ADDABLE.map(({ kind, label }) => (
            <Button
              key={kind}
              size="sm"
              variant="subtle"
              data-testid={`tikz-add-${kind}`}
              onClick={() => add(defaultShape(kind))}
            >
              + {String(t[label])}
            </Button>
          ))}
          <span className="mx-1 h-5 w-px bg-border" />
          <IconButton label={t.undo} disabled={!fig.canUndo} onClick={fig.undo} testId="tikz-undo">
            <Undo2 className="size-4" />
          </IconButton>
          <IconButton label={t.redo} disabled={!fig.canRedo} onClick={fig.redo}>
            <Redo2 className="size-4" />
          </IconButton>
          <IconButton label={t.duplicate} disabled={!selected} onClick={duplicate}>
            <Copy className="size-4" />
          </IconButton>
          <IconButton label={t.remove} disabled={!selected} onClick={remove} testId="tikz-remove">
            <Trash2 className="size-4" />
          </IconButton>
          <IconButton label={t.snap} active={snap} onClick={() => setSnap((v) => !v)}>
            <Grid3x3 className="size-4" />
          </IconButton>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              fig.commit(() => ({ shapes: [], options: doc.options }));
              setSelectedId(null);
            }}
          >
            {t.clear}
          </Button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[11rem_minmax(0,1fr)_19rem] gap-2 max-lg:grid-cols-[minmax(0,1fr)_16rem]">
          <aside
            className="min-h-0 overflow-auto rounded-md border border-border p-2 max-lg:hidden"
            aria-label={t.pieces}
          >
            {CATS.map((c) => (
              <section key={c} className="mb-2">
                <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                  {t[c]}
                </h3>
                <div className="flex flex-col">
                  {PIECES.filter((p) => p.category === c).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      data-testid={`tikz-piece-${p.id}`}
                      onClick={() => {
                        setPiece(p.id);
                        setTool('piece');
                      }}
                      className={cn(
                        'rounded px-2 py-1 text-left text-sm hover:bg-muted',
                        tool === 'piece' && piece === p.id && 'bg-primary/15 text-primary',
                      )}
                    >
                      {locale === 'en' ? p.en : p.pt}
                    </button>
                  ))}
                </div>
              </section>
            ))}
            {tool === 'piece' && <p className="text-xs text-muted-foreground">{t.piecePlace}</p>}
          </aside>

          <div className="min-h-0 overflow-hidden rounded-md border border-border">
            <TikzCanvas
              shapes={doc.shapes}
              selectedId={selectedId}
              tool={tool}
              piece={piece}
              snap={snap}
              onSelect={setSelectedId}
              onAdd={add}
              onEdit={edit}
            />
          </div>

          <div className="flex min-h-0 flex-col gap-2 overflow-auto">
            <section className="rounded-md border border-border">
              <h3 className="border-b border-border px-3 py-1.5 text-xs font-semibold uppercase text-muted-foreground">
                {t.props}
              </h3>
              <TikzInspector
                shape={selected}
                update={(fn) => {
                  if (selectedId) edit(selectedId, fn, false);
                }}
              />
            </section>
            <section className="flex min-h-40 flex-1 flex-col rounded-md border border-border">
              <h3 className="flex items-center justify-between border-b border-border px-3 py-1.5 text-xs font-semibold uppercase text-muted-foreground">
                {t.code}
                <button
                  type="button"
                  className="normal-case text-primary hover:underline"
                  data-testid="tikz-edit-code"
                  onClick={() => {
                    if (!editing) setDraft(code);
                    setEditing((v) => !v);
                  }}
                >
                  {editing ? t.doneEditing : t.editCode}
                </button>
              </h3>
              {editing ? (
                <textarea
                  className="min-h-32 flex-1 resize-none bg-background p-2 font-mono text-xs outline-none"
                  value={draft}
                  spellCheck={false}
                  data-testid="tikz-code-input"
                  onChange={(e) => {
                    setDraft(e.target.value);
                    replaceFrom(e.target.value);
                  }}
                />
              ) : (
                <pre
                  className="min-h-32 flex-1 overflow-auto p-1 font-mono text-xs"
                  data-testid="tikz-code"
                >
                  {rows.map((r, i) => (
                    <div
                      key={i}
                      onClick={() => r.id && setSelectedId(r.id)}
                      className={cn(
                        'cursor-default whitespace-pre px-1',
                        r.id && r.id === selectedId && 'bg-primary/20',
                      )}
                    >
                      {r.text}
                    </div>
                  ))}
                </pre>
              )}
            </section>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
          <Button
            variant="primary"
            size="md"
            data-testid="tikz-insert"
            disabled={!hasProject || doc.shapes.length === 0}
            onClick={() => {
              insert(code, preambleFor(doc.shapes));
              onClose();
            }}
          >
            {t.insert}
          </Button>
          <Button variant="outline" onClick={() => void copy()} data-testid="tikz-copy">
            <ClipboardCopy /> {copied ? t.copied : t.copy}
          </Button>
          <input
            className="h-8 w-36 rounded-md border border-border bg-background px-2 text-sm"
            value={name}
            aria-label={t.figName}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            variant="outline"
            disabled={!hasProject || !name.trim() || doc.shapes.length === 0}
            data-testid="tikz-save"
            onClick={() => void saveFig(name.trim(), code)}
          >
            <Save /> {t.save}
          </Button>
          {library.length > 0 && (
            <label className="flex items-center gap-1 text-sm">
              <FolderOpen className="size-4" /> {t.library}
              <select
                className="h-8 rounded-md border border-border bg-background px-1"
                value=""
                data-testid="tikz-library"
                onChange={(e) => {
                  const n = e.target.value;
                  if (n)
                    void readFig(n).then((text) => {
                      if (text) {
                        replaceFrom(text);
                        setName(n);
                      }
                    });
                }}
              >
                <option value="">{t.openFig}…</option>
                {library.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              {library.includes(name) && (
                <IconButton label={t.remove} onClick={() => void removeFig(name)}>
                  <Trash2 className="size-4" />
                </IconButton>
              )}
            </label>
          )}
          <p className="ml-auto max-w-md text-xs text-muted-foreground">{t.hint}</p>
        </div>
        <p className="text-xs text-muted-foreground">
          {t.preamble}: <code>{preambleFor(doc.shapes).join(' ')}</code>
        </p>
      </div>
    </Dialog>
  );
}
