import { RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { trashDaysLeft } from 'capivatex-core';
import { useApp, useT } from '../context';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

/** Confirmação de "apagar projeto": o projeto vai para a lixeira por 30 dias. */
export function TrashConfirm({
  name,
  onCancel,
  onConfirm,
}: {
  name: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useT();
  return (
    <Dialog open={name !== null} onClose={onCancel} title={t('trashTitle')} testId="trash-dialog">
      <div className="space-y-4 p-4">
        <p className="font-medium">{name}</p>
        <p className="text-sm text-muted-foreground">{t('trashBody')}</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel} data-autofocus>
            {t('cancel')}
          </Button>
          <Button variant="primary" onClick={onConfirm} data-testid="trash-confirm">
            <Trash2 /> {t('trashConfirm')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Lixeira na página inicial: restaurar ou apagar de vez; o que passa de 30 dias some sozinho. */
export function TrashSection() {
  const t = useT();
  const locale = useApp((s) => s.settings.locale);
  const items = useApp((s) => s.trash.items);
  const load = useApp((s) => s.trashLoad);
  const restore = useApp((s) => s.trashRestore);
  const purge = useApp((s) => s.trashPurge);
  const empty = useApp((s) => s.trashEmpty);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="mt-8" data-testid="trash-section">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        data-testid="trash-toggle"
        className="flex items-center gap-2 text-lg font-medium"
      >
        <Trash2 className="size-5" /> {t('trashSection')} ({items.length})
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-muted-foreground">{t('trashHint')}</p>
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('trashEmptyList')}</p>
          ) : (
            <>
              <ul className="space-y-2">
                {items.map((p) => (
                  <li
                    key={p.id}
                    data-testid="trash-item"
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-panel p-3"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {t('trashDeleted')} {new Date(p.deletedMs).toLocaleDateString(locale)} ·{' '}
                        {trashDaysLeft(p.deletedMs)} {t('trashDaysLeft')}
                      </span>
                    </span>
                    <Button
                      variant="outline"
                      onClick={() => void restore(p.id)}
                      data-testid="trash-restore"
                    >
                      <RotateCcw /> {t('trashRestore')}
                    </Button>
                    <Button
                      variant="outline"
                      data-testid="trash-purge"
                      onClick={() => window.confirm(t('trashPurgeConfirm')) && void purge(p.id)}
                    >
                      <Trash2 /> {t('trashPurge')}
                    </Button>
                  </li>
                ))}
              </ul>
              <Button
                variant="outline"
                onClick={() => window.confirm(t('trashPurgeConfirm')) && void empty()}
              >
                {t('trashEmptyAll')}
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
