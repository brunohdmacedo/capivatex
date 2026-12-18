import { Download, GitBranch, Lock, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { normalizeText } from 'capivatex-templates';
import { useApp, useT } from '../context';
import { overleafGitUrl } from '../remoteActions';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

const INPUT =
  'h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-primary/40';

type Tab = 'github' | 'overleaf';

/** Projetos que moram no GitHub (lista da conta, privados inclusive) ou no Overleaf (lista guardada). */
export function RemoteReposDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const remote = useApp((s) => s.remote);
  const loadGithub = useApp((s) => s.remoteLoadGithub);
  const loadOverleaf = useApp((s) => s.remoteLoadOverleaf);
  const addOverleaf = useApp((s) => s.remoteAddOverleaf);
  const removeOverleaf = useApp((s) => s.remoteRemoveOverleaf);
  const clone = useApp((s) => s.remoteClone);
  const unlocked = useApp((s) => s.vault.unlocked);
  const [tab, setTab] = useState<Tab>('github');
  const [filter, setFilter] = useState('');
  const [link, setLink] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    if (!open) return;
    loadOverleaf();
    void loadGithub(); // sem conta/cofre aberto, mostra o que fazer
  }, [open, unlocked, loadGithub, loadOverleaf]);

  const busy = remote.cloning !== null;
  const words = normalizeText(filter).split(' ').filter(Boolean);
  const matches = (text: string) => {
    const n = normalizeText(text);
    return words.every((w) => n.includes(w));
  };
  const repos = remote.github.repos.filter((r) => matches(`${r.fullName} ${r.description}`));
  const projects = remote.overleaf.filter((p) => matches(`${p.name} ${p.id}`));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('remoteTitle')}
      testId="remote-dialog"
      className="max-w-2xl"
    >
      <div className="space-y-3 p-4 text-sm">
        <div className="flex gap-1" role="tablist">
          {(['github', 'overleaf'] as const).map((id) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              data-testid={`remote-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded-md px-3 py-1.5 ${tab === id ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60'}`}
            >
              {id === 'github' ? 'GitHub' : 'Overleaf'}
            </button>
          ))}
        </div>
        {busy && (
          <p className="rounded-md bg-muted px-3 py-2" data-testid="remote-cloning">
            {t('remoteCloning')} {remote.cloning}…
          </p>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            className={`${INPUT} w-full pl-8`}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t('remoteFilter')}
            aria-label={t('remoteFilter')}
            data-testid="remote-filter"
          />
        </div>

        {tab === 'github' ? (
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">{t('remoteGithubHelp')}</p>
              <Button
                size="icon"
                title={t('remoteReload')}
                aria-label={t('remoteReload')}
                onClick={() => void loadGithub()}
              >
                <RefreshCw />
              </Button>
            </div>
            {remote.github.status === 'loading' && <p>{t('remoteLoading')}</p>}
            {remote.github.error && (
              <p className="text-danger" data-testid="remote-github-error">
                {remote.github.error}
              </p>
            )}
            <ul className="max-h-80 space-y-1 overflow-auto" data-testid="remote-github-list">
              {repos.map((r) => (
                <li
                  key={r.fullName}
                  className="flex items-center gap-2 rounded-md border border-border p-2"
                >
                  <GitBranch className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 font-medium">
                      <span className="truncate">{r.fullName}</span>
                      {r.private && (
                        <span
                          className="inline-flex items-center gap-0.5 rounded bg-muted px-1 text-xs font-normal"
                          data-testid="remote-private"
                        >
                          <Lock className="size-3" /> {t('remotePrivate')}
                        </span>
                      )}
                    </span>
                    {r.description && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {r.description}
                      </span>
                    )}
                  </span>
                  <Button
                    disabled={busy}
                    onClick={() => void clone(r.cloneUrl, r.name).then((ok) => ok && onClose())}
                    data-testid="remote-clone"
                  >
                    <Download /> {t('remoteDownload')}
                  </Button>
                </li>
              ))}
            </ul>
            {remote.github.status === 'ready' && repos.length === 0 && (
              <p className="text-muted-foreground">{t('remoteNone')}</p>
            )}
          </section>
        ) : (
          <section className="space-y-2">
            <p className="text-xs text-muted-foreground">{t('remoteOverleafHelp')}</p>
            <div className="flex flex-wrap gap-2">
              <input
                className={INPUT}
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://www.overleaf.com/project/…"
                aria-label={t('remoteOverleafLink')}
                data-testid="overleaf-link"
              />
              <input
                className={`${INPUT} max-w-48`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('projectName')}
                aria-label={t('projectName')}
                data-testid="overleaf-name"
              />
              <Button
                onClick={() => {
                  if (addOverleaf(link, name)) {
                    setLink('');
                    setName('');
                  }
                }}
                data-testid="overleaf-add"
              >
                {t('remoteAdd')}
              </Button>
            </div>
            <ul className="max-h-72 space-y-1 overflow-auto" data-testid="overleaf-list">
              {projects.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center gap-2 rounded-md border border-border p-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{p.id}</span>
                  </span>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void clone(overleafGitUrl(p.id), p.name).then((ok) => ok && onClose())
                    }
                    data-testid="overleaf-clone"
                  >
                    <Download /> {t('remoteDownload')}
                  </Button>
                  <Button
                    size="icon"
                    title={t('remoteRemove')}
                    aria-label={t('remoteRemove')}
                    onClick={() => removeOverleaf(p.id)}
                    data-testid="overleaf-remove"
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
            {remote.overleaf.length === 0 && (
              <p className="text-muted-foreground">{t('remoteNone')}</p>
            )}
          </section>
        )}
      </div>
    </Dialog>
  );
}
