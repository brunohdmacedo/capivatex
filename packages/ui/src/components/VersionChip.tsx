import { Check, Loader2, RefreshCw, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { DesktopUpdate } from 'capivatex-core';
import { useApp, useT } from '../context';
import { CHANGELOG } from '../data/changelog';

type State =
  | { kind: 'checking' }
  | { kind: 'ok' }
  | { kind: 'new'; update: DesktopUpdate }
  | { kind: 'web-new' }
  | { kind: 'busy'; percent: number | null }
  | { kind: 'error'; message: string };

const clean = (v: string) => v.replace(/^v/, '');

/**
 * Pastilha no canto inferior esquerdo (flutuante na tela inicial; dentro da barra de status no editor, para não cobrir o conteúdo): verde com a versão quando está atualizado, vermelha quando há
 * versão nova. No aplicativo de computador consulta o Release do GitHub; na web, o service worker.
 */
export function VersionChip({ inline = false }: { inline?: boolean }) {
  const t = useT();
  const updates = useApp((s) => s.appUpdates);
  const installer = useApp((s) => s.installer);
  const openExternal = useApp((s) => s.openExternal);
  const [version, setVersion] = useState(clean(CHANGELOG[0]?.version ?? ''));
  const [state, setState] = useState<State>({ kind: installer ? 'checking' : 'ok' });

  const check = useCallback(async () => {
    if (!installer) return;
    setState({ kind: 'checking' });
    try {
      const update = await installer.check();
      setState(update ? { kind: 'new', update } : { kind: 'ok' });
    } catch {
      setState({ kind: 'ok' }); // sem internet: não alarma, mostra a versão instalada
    }
  }, [installer]);

  useEffect(() => {
    if (!installer) return;
    void installer.version().then(
      (v) => setVersion(clean(v)),
      () => undefined,
    );
    const timer = setTimeout(() => void check(), 3000);
    return () => clearTimeout(timer);
  }, [installer, check]);

  useEffect(() => {
    if (installer || !updates) return;
    return updates.subscribe((e) => e === 'update-available' && setState({ kind: 'web-new' }));
  }, [installer, updates]);

  const install = async (update: DesktopUpdate) => {
    if (!installer || !update.installable) return void openExternal(update.page);
    setState({ kind: 'busy', percent: null });
    const off = await installer.onProgress((percent) => setState({ kind: 'busy', percent }));
    try {
      await installer.install(update);
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    } finally {
      off();
    }
  };

  const red = state.kind === 'new' || state.kind === 'web-new' || state.kind === 'error';
  const color = red
    ? 'border-red-500/60 bg-red-500/15 text-red-600 dark:text-red-400'
    : 'border-green-500/50 bg-green-500/15 text-green-700 dark:text-green-400';

  let label: string;
  let Icon = Check;
  let onClick: (() => void) | undefined;
  switch (state.kind) {
    case 'checking':
      label = `v${version} · ${t('versionChecking')}`;
      Icon = Loader2;
      break;
    case 'new':
      label = `${t('versionNew')} ${state.update.version} · ${state.update.installable ? t('updateInstall') : t('updateDownloadPage')}`;
      Icon = TriangleAlert;
      onClick = () => void install(state.update);
      break;
    case 'web-new':
      label = `${t('versionNew')} · ${t('versionReload')}`;
      Icon = TriangleAlert;
      onClick = () => void updates?.apply();
      break;
    case 'busy':
      label = `${t('updateDownloading')} ${state.percent ?? ''}${state.percent != null ? '%' : ''}`;
      Icon = Loader2;
      break;
    case 'error':
      label = `${t('updateFailed')}: ${state.message}`;
      Icon = TriangleAlert;
      break;
    default:
      label = `v${version} · ${t('versionOk')}`;
  }

  return (
    <div
      className={`${inline ? 'relative' : 'fixed bottom-12 left-3 z-40 shadow-sm backdrop-blur'} flex max-w-[min(26rem,calc(100vw-1.5rem))] items-center gap-1 rounded-full border text-xs ${color}`}
      data-testid="version-chip"
      data-state={state.kind}
    >
      <button
        type="button"
        disabled={!onClick}
        onClick={onClick}
        className="flex min-w-0 items-center gap-1.5 rounded-full py-1 pl-2.5 pr-1.5 enabled:cursor-pointer"
      >
        <Icon className={`size-3.5 shrink-0 ${Icon === Loader2 ? 'animate-spin' : ''}`} />
        <span className="truncate">{label}</span>
      </button>
      {installer && state.kind !== 'busy' && state.kind !== 'checking' && (
        <button
          type="button"
          onClick={() => void check()}
          title={t('versionRecheck')}
          aria-label={t('versionRecheck')}
          className="mr-1 rounded-full p-1 hover:bg-foreground/10"
        >
          <RefreshCw className="size-3" />
        </button>
      )}
    </div>
  );
}
