import { Clock, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { collapseDiff, diffLines, type FileDiff, type SnapshotMeta } from 'capivatex-core';
import { useApp, useT } from '../context';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

const INPUT =
  'h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-primary/40';

const CHANGE_MARK = { added: '+', removed: '−', modified: '~' } as const;

function DiffView({ from, to }: { from: string; to: string }) {
  const t = useT();
  const hunks = useMemo(() => collapseDiff(diffLines(from, to), 3), [from, to]);
  if (hunks.length === 0)
    return <p className="p-3 text-sm text-muted-foreground">{t('historyNoChanges')}</p>;
  return (
    <pre className="overflow-auto p-0 font-mono text-xs leading-5" data-testid="history-diff">
      {hunks.map((h, i) =>
        h.kind === 'gap' ? (
          <div key={i} className="bg-muted px-2 text-muted-foreground">
            … {h.hidden} {t('historyHidden')}
          </div>
        ) : (
          <div
            key={i}
            className={
              h.kind === 'add'
                ? 'bg-primary/15 px-2'
                : h.kind === 'del'
                  ? 'bg-danger/15 px-2 line-through decoration-danger/50'
                  : 'px-2 text-muted-foreground'
            }
          >
            <span className="mr-2 inline-block w-3 select-none">
              {h.kind === 'add' ? '+' : h.kind === 'del' ? '−' : ' '}
            </span>
            {h.text || ' '}
          </div>
        ),
      )}
    </pre>
  );
}

export function HistoryDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const locale = useApp((s) => s.settings.locale);
  const list = useApp((s) => s.historyList);
  const save = useApp((s) => s.historySave);
  const compare = useApp((s) => s.historyCompare);
  const restore = useApp((s) => s.historyRestore);
  const remove = useApp((s) => s.historyDelete);
  const project = useApp((s) => s.project?.root);
  const [items, setItems] = useState<SnapshotMeta[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [files, setFiles] = useState<FileDiff[]>([]);
  const [texts, setTexts] = useState<{ from: Record<string, string>; to: Record<string, string> }>({
    from: {},
    to: {},
  });
  const [path, setPath] = useState<string | null>(null);

  const reload = useCallback(async () => setItems(await list()), [list]);
  useEffect(() => {
    if (open) void reload();
    else setSelected(null);
  }, [open, reload, project]);

  const select = async (id: string) => {
    setSelected(id);
    const result = await compare(id).catch(() => null);
    if (!result) return;
    setFiles(result.files);
    setTexts({ from: result.from, to: result.to });
    setPath(result.files[0]?.path ?? null);
  };

  const confirmRestore = async (file?: string) => {
    if (!selected) return;
    if (!window.confirm(file ? t('historyConfirmFile') : t('historyConfirmAll'))) return;
    if (await restore(selected, file)) {
      onClose();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('history')}
      className="max-w-4xl"
      testId="history-dialog"
    >
      <div className="space-y-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save(label).then(() => {
              setLabel('');
              return reload();
            });
          }}
        >
          <input
            className={INPUT}
            placeholder={t('historyLabel')}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            data-testid="history-label"
          />
          <Button type="submit" variant="primary" data-testid="history-save">
            <Clock /> {t('historySave')}
          </Button>
        </form>

        <div className="grid min-h-64 gap-3 md:grid-cols-[16rem_1fr]">
          <ul className="max-h-80 space-y-1 overflow-auto" data-testid="history-list">
            {items.length === 0 && (
              <li className="text-sm text-muted-foreground">{t('historyEmpty')}</li>
            )}
            {items.map((m) => (
              <li key={m.id}>
                <button
                  className={`w-full rounded-md border px-2 py-1 text-left text-sm ${selected === m.id ? 'border-primary bg-muted' : 'border-border hover:bg-muted'}`}
                  onClick={() => void select(m.id)}
                  data-testid="history-item"
                >
                  <div className="font-medium">{m.label || t('historyAuto')}</div>
                  <div className="text-xs text-muted-foreground">
                    {new Date(m.at).toLocaleString(locale)} · {m.files} {t('historyFiles')}
                  </div>
                </button>
              </li>
            ))}
          </ul>

          <div className="min-w-0 space-y-2">
            {!selected ? (
              <p className="text-sm text-muted-foreground">{t('historyPick')}</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void confirmRestore()}
                    data-testid="history-restore"
                  >
                    <RotateCcw /> {t('historyRestoreAll')}
                  </Button>
                  {path && files.some((f) => f.path === path && f.change !== 'added') && (
                    <Button variant="outline" size="sm" onClick={() => void confirmRestore(path)}>
                      {t('historyRestoreFile')}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    className="ml-auto"
                    onClick={() =>
                      void remove(selected).then(() => {
                        setSelected(null);
                        return reload();
                      })
                    }
                    aria-label={t('delete')}
                  >
                    <Trash2 />
                  </Button>
                </div>
                {files.length === 0 ? (
                  <p className="text-sm text-muted-foreground" data-testid="history-same">
                    {t('historyNoChanges')}
                  </p>
                ) : (
                  <div className="grid gap-2 lg:grid-cols-[12rem_1fr]">
                    <ul className="space-y-0.5 text-xs" data-testid="history-files">
                      {files.map((f) => (
                        <li key={f.path}>
                          <button
                            className={`w-full truncate rounded px-1 py-0.5 text-left ${path === f.path ? 'bg-muted font-medium' : 'hover:bg-muted'}`}
                            onClick={() => setPath(f.path)}
                          >
                            {CHANGE_MARK[f.change]} {f.path}{' '}
                            <span className="text-muted-foreground">
                              +{f.added} −{f.removed}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="max-h-72 overflow-auto rounded-md border border-border">
                      {path && <DiffView from={texts.from[path] ?? ''} to={texts.to[path] ?? ''} />}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
