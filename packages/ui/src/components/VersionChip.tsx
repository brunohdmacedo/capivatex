import { Check, Loader2, RefreshCw, TriangleAlert } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { DesktopUpdate } from 'capivatex-core';
import { useApp, useT } from '../context';
import { CHANGELOG } from '../data/changelog';
import { Dialog } from './ui/dialog';
import { Button } from './ui/button';

export type VersionState =
  | { kind: 'checking' }
  | { kind: 'ok' }
  | { kind: 'new'; update: DesktopUpdate }
  | { kind: 'web-new' }
  | { kind: 'busy'; percent: number | null }
  | { kind: 'error'; message: string };

interface VersionApi {
  version: string;
  state: VersionState;
  /** Versão mais nova, quando há (desktop). */
  latest: string | null;
  check(): Promise<void>;
  /** Baixa e instala (desktop) ou recarrega (web). */
  apply(): Promise<void>;
  canCheck: boolean;
}

const clean = (v: string) => v.replace(/^v/, '');
const Ctx = createContext<VersionApi | null>(null);

/** Uma consulta de versão só, compartilhada pelo rodapé e pelo pop-up da tela inicial. */
export function VersionProvider({ children }: { children: ReactNode }) {
  const updates = useApp((s) => s.appUpdates);
  const installer = useApp((s) => s.installer);
  const openExternal = useApp((s) => s.openExternal);
  const [version, setVersion] = useState(clean(CHANGELOG[0]?.version ?? ''));
  const [state, setState] = useState<VersionState>({ kind: installer ? 'checking' : 'ok' });
  const [pending, setPending] = useState<DesktopUpdate | null>(null);

  const check = useCallback(async () => {
    if (!installer) return;
    setState({ kind: 'checking' });
    try {
      const update = await installer.check();
      setPending(update);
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
    const timer = setTimeout(() => void check(), 2000);
    return () => clearTimeout(timer);
  }, [installer, check]);

  useEffect(() => {
    if (installer || !updates) return;
    return updates.subscribe((e) => e === 'update-available' && setState({ kind: 'web-new' }));
  }, [installer, updates]);

  const apply = useCallback(async () => {
    if (!installer) return void updates?.apply();
    const update = pending;
    if (!update) return;
    if (!update.installable) return void openExternal(update.page);
    setState({ kind: 'busy', percent: null });
    const off = await installer.onProgress((percent) => setState({ kind: 'busy', percent }));
    try {
      await installer.install(update);
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    } finally {
      off();
    }
  }, [installer, updates, pending, openExternal]);

  const api = useMemo<VersionApi>(
    () => ({
      version,
      state,
      latest: pending ? clean(pending.version) : null,
      check,
      apply,
      canCheck: !!installer,
    }),
    [version, state, pending, check, apply, installer],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

function useVersion(): VersionApi | null {
  return useContext(Ctx);
}

/**
 * Indicador de versão no rodapé (tela inicial e barra de status do editor): verde com a versão quando
 * está atualizado, vermelho quando há versão nova (clique para instalar). O botão de seta confere de novo.
 */
export function VersionChip() {
  const t = useT();
  const v = useVersion();
  if (!v) return null;
  const { state, version } = v;
  const red = state.kind === 'new' || state.kind === 'web-new' || state.kind === 'error';
  const color = red
    ? 'border-red-500/60 bg-red-500/15 text-red-600 dark:text-red-400'
    : 'border-green-500/50 bg-green-500/15 text-green-700 dark:text-green-400';

  let label = `v${version} · ${t('versionOk')}`;
  let Icon = Check;
  let clickable = false;
  switch (state.kind) {
    case 'checking':
      label = `v${version} · ${t('versionChecking')}`;
      Icon = Loader2;
      break;
    case 'new':
      label = `v${version} → ${t('versionNew')} ${clean(state.update.version)} · ${state.update.installable ? t('updateInstall') : t('updateDownloadPage')}`;
      Icon = TriangleAlert;
      clickable = true;
      break;
    case 'web-new':
      label = `v${version} · ${t('versionNew')} · ${t('versionReload')}`;
      Icon = TriangleAlert;
      clickable = true;
      break;
    case 'busy':
      label = `${t('updateDownloading')} ${state.percent ?? ''}${state.percent != null ? '%' : ''}`;
      Icon = Loader2;
      break;
    case 'error':
      label = `${t('updateFailed')}: ${state.message}`;
      Icon = TriangleAlert;
      break;
  }

  return (
    <div
      className={`relative flex max-w-[min(34rem,calc(100vw-1.5rem))] items-center gap-1 rounded-full border text-xs ${color}`}
      data-testid="version-chip"
      data-state={state.kind}
    >
      <button
        type="button"
        disabled={!clickable}
        onClick={() => void v.apply()}
        className="flex min-w-0 items-center gap-1.5 rounded-full py-0.5 pl-2.5 pr-1.5 enabled:cursor-pointer"
      >
        <Icon className={`size-3.5 shrink-0 ${Icon === Loader2 ? 'animate-spin' : ''}`} />
        <span className="truncate">{label}</span>
      </button>
      {v.canCheck && state.kind !== 'busy' && state.kind !== 'checking' && (
        <button
          type="button"
          onClick={() => void v.check()}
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

/** Pop-up da tela inicial: só aparece quando a versão instalada não é a mais nova (uma vez por versão e sessão). */
export function UpdatePopup() {
  const t = useT();
  const v = useVersion();
  const [dismissed, setDismissed] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('capivatex.popup');
    } catch {
      return null;
    }
  });
  if (!v) return null;
  const outdated = v.state.kind === 'new' || v.state.kind === 'web-new';
  const key = v.latest ?? 'web';
  const open = outdated && dismissed !== key;
  const close = () => {
    setDismissed(key);
    try {
      sessionStorage.setItem('capivatex.popup', key);
    } catch {
      /* sem sessionStorage: só fecha */
    }
  };
  const installable =
    v.state.kind === 'web-new' || (v.state.kind === 'new' && v.state.update.installable);
  return (
    <Dialog open={open} onClose={close} title={t('updateAvailable')} testId="update-popup">
      <div className="space-y-4 p-1 text-sm">
        <p>
          {t('versionInstalled')} <b>v{v.version}</b>
          {v.latest && (
            <>
              {' · '}
              {t('versionNew')} <b>v{v.latest}</b>
            </>
          )}
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={close}>{t('updateLater')}</Button>
          <Button
            variant="primary"
            onClick={() => {
              close();
              void v.apply();
            }}
          >
            {v.state.kind === 'web-new'
              ? t('reload')
              : installable
                ? t('updateInstall')
                : t('updateDownloadPage')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
