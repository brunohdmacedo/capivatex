import { CheckCircle2, Download, Loader2, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { PackageInfo } from 'capivatex-core';
import { useApp, useT } from '../context';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

/** Quantos resultados renderizar (a lista do MiKTeX tem ~9.500 pacotes). */
const MAX_VISIBLE = 150;

/** Filtra por id ou título; resultados cujo id começa com a busca vêm primeiro. */
export function filterPackages(
  list: PackageInfo[],
  query: string,
  onlyInstalled: boolean,
): PackageInfo[] {
  const q = query.trim().toLowerCase();
  const matches = list.filter(
    (p) =>
      (!onlyInstalled || p.installed) &&
      (!q || p.id.toLowerCase().includes(q) || p.title.toLowerCase().includes(q)),
  );
  if (!q) return matches;
  const rank = (p: PackageInfo) =>
    p.id.toLowerCase() === q ? 0 : p.id.toLowerCase().startsWith(q) ? 1 : 2;
  return [...matches].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
}

export function PackagesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const pkgs = useApp((s) => s.packages);
  const engine = useApp((s) => s.settings.engine);
  const autoInstall = useApp((s) => s.settings.autoInstall);
  const updateSettings = useApp((s) => s.updateSettings);
  const loadPackages = useApp((s) => s.loadPackages);
  const install = useApp((s) => s.installPackage);
  const remove = useApp((s) => s.removePackage);
  const [query, setQuery] = useState('');
  const [onlyInstalled, setOnlyInstalled] = useState(false);
  // Remover exige um segundo clique: remover um pacote base quebra todas as compilações.
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const deferred = useDeferredValue(query);

  useEffect(() => {
    if (open && pkgs.kind === null && !pkgs.loading && !pkgs.error) void loadPackages();
  }, [open, pkgs.kind, pkgs.loading, pkgs.error, loadPackages]);

  const results = useMemo(
    () => filterPackages(pkgs.list, deferred, onlyInstalled),
    [pkgs.list, deferred, onlyInstalled],
  );
  const installedCount = useMemo(() => pkgs.list.filter((p) => p.installed).length, [pkgs.list]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('packages')}
      className="w-[min(94vw,46rem)]"
      testId="packages-dialog"
    >
      <div className="flex flex-col gap-3 text-sm">
        {engine === 'tectonic' && (
          <p className="rounded-md bg-primary/10 p-2.5 text-xs">{t('tectonicPackagesNote')}</p>
        )}
        {pkgs.kind === 'miktex' && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={autoInstall}
              onChange={(e) => updateSettings({ autoInstall: e.target.checked })}
            />
            {t('autoInstallPackages')}
          </label>
        )}
        {pkgs.loading && (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> {t('loadingPackages')}
          </p>
        )}
        {pkgs.error && !pkgs.loading && (
          <div className="flex items-center gap-2 rounded-md border border-danger/40 p-3 text-danger">
            <span className="min-w-0 flex-1 break-words">{pkgs.error}</span>
            <Button size="sm" variant="outline" onClick={() => void loadPackages()}>
              <RotateCcw /> {t('retry')}
            </Button>
          </div>
        )}
        {pkgs.kind === 'none' && <p className="text-muted-foreground">{t('noPackageManager')}</p>}
        {(pkgs.kind === 'miktex' || pkgs.kind === 'texlive') && !pkgs.loading && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  data-autofocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('searchPackages')}
                  aria-label={t('searchPackages')}
                  data-testid="package-search"
                  className="h-9 w-full rounded-md border border-border bg-background pl-8 pr-2 outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={onlyInstalled}
                  onChange={(e) => setOnlyInstalled(e.target.checked)}
                />
                {t('onlyInstalled')}
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              {pkgs.kind === 'miktex' ? 'MiKTeX' : 'TeX Live'} · {pkgs.list.length}{' '}
              {t('packagesTotal')} · {installedCount} {t('installed')}
            </p>
            <ul className="divide-y divide-border rounded-md border border-border">
              {results.slice(0, MAX_VISIBLE).map((p) => (
                <li
                  key={p.id}
                  className="flex items-center gap-3 px-3 py-2"
                  data-testid={`package-${p.id}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-mono text-[13px]">
                      {p.id}
                      {p.installed && (
                        <CheckCircle2
                          className="size-3.5 text-primary"
                          aria-label={t('installed')}
                        />
                      )}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{p.title}</span>
                  </span>
                  {pkgs.busy === p.id ? (
                    <Loader2 className="size-4 animate-spin text-muted-foreground" />
                  ) : p.installed ? (
                    <Button
                      size="sm"
                      variant={confirmRemove === p.id ? 'danger' : 'outline'}
                      disabled={!!pkgs.busy}
                      onClick={() => {
                        if (confirmRemove !== p.id) return setConfirmRemove(p.id);
                        setConfirmRemove(null);
                        void remove(p.id);
                      }}
                      onBlur={() => setConfirmRemove((c) => (c === p.id ? null : c))}
                      data-testid={`remove-${p.id}`}
                    >
                      <Trash2 /> {confirmRemove === p.id ? t('confirmRemove') : t('remove')}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={!!pkgs.busy}
                      onClick={() => void install(p.id)}
                      data-testid={`install-${p.id}`}
                    >
                      <Download /> {t('install')}
                    </Button>
                  )}
                </li>
              ))}
              {results.length === 0 && (
                <li className="p-4 text-center text-muted-foreground">{t('noResults')}</li>
              )}
            </ul>
            {results.length > MAX_VISIBLE && (
              <p className="text-center text-xs text-muted-foreground">
                {t('refineSearch')} ({results.length - MAX_VISIBLE})
              </p>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
