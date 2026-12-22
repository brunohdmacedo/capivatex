import { useEffect } from 'react';
import { Toaster, toast } from 'sonner';
import type { AppUpdates, Platform } from 'capivatex-core';
import { AppStoreProvider, useApp, useResolvedDark, useT } from './context';
import { Home } from './components/Home';
import { Workspace } from './components/Workspace';

function Shell({ updates }: { updates?: AppUpdates }) {
  const t = useT();
  const dark = useResolvedDark();
  const project = useApp((s) => s.project);
  const lastError = useApp((s) => s.lastError);
  const clearError = useApp((s) => s.clearError);
  const lastNotice = useApp((s) => s.lastNotice);
  const clearNotice = useApp((s) => s.clearNotice);
  const detectEngines = useApp((s) => s.detectEngines);
  const texInstallRefresh = useApp((s) => s.texInstallRefresh);
  const brumareWatch = useApp((s) => s.brumareWatch);
  const brumareSync = useApp((s) => s.brumareSync);
  const openRoot = useApp((s) => s.project?.root);
  const brumareCited = useApp((s) => s.projectIndex.brumareCited);
  const installer = useApp((s) => s.installer);
  const openExternal = useApp((s) => s.openExternal);

  // Ponte com o BrUMaRe: importa o que ele enviou e publica os projetos (e as citações do aberto).
  useEffect(() => brumareWatch(), [brumareWatch]);
  useEffect(() => {
    void brumareSync();
  }, [brumareSync, openRoot, brumareCited]);

  useEffect(() => {
    void detectEngines();
    void texInstallRefresh();
  }, [detectEngines, texInstallRefresh]);

  // Aplicativo de computador: avisa de versão nova (Release do GitHub); só instala se a pessoa confirmar.
  useEffect(() => {
    if (!installer) return;
    let off: (() => void) | undefined;
    const timer = setTimeout(() => {
      void installer
        .check()
        .then((u) => {
          if (!u || localStorage.getItem('capivatex.update.skip') === u.version) return;
          const run = async () => {
            if (!u.installable) return openExternal(u.page);
            off = await installer.onProgress((p) =>
              toast.loading(`${t('updateDownloading')} ${p}%`, { id: 'app-update' }),
            );
            toast.loading(t('updateDownloading'), { id: 'app-update' });
            try {
              await installer.install(u);
              toast.success(t('updateInstalling'), { id: 'app-update', duration: Infinity });
            } catch (e) {
              toast.error(`${t('updateFailed')}: ${e instanceof Error ? e.message : String(e)}`, {
                id: 'app-update',
                duration: Infinity,
                action: {
                  label: t('updateDownloadPage'),
                  onClick: () => void openExternal(u.page),
                },
              });
            } finally {
              off?.();
            }
          };
          toast(`${t('updateAvailable')} ${u.version}`, {
            id: 'app-update',
            duration: Infinity,
            action: {
              label: u.installable ? t('updateInstall') : t('updateDownloadPage'),
              onClick: () => void run(),
            },
            cancel: {
              label: t('updateLater'),
              onClick: () => localStorage.setItem('capivatex.update.skip', u.version),
            },
          });
        })
        .catch(() => undefined); // sem internet: segue sem avisar
    }, 6000);
    return () => {
      clearTimeout(timer);
      off?.();
    };
    // t muda com o idioma; a consulta deve rodar uma vez só.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [installer]);

  useEffect(() => {
    if (!lastNotice) return;
    toast.success(lastNotice);
    clearNotice();
  }, [lastNotice, clearNotice]);

  useEffect(() => {
    if (!lastError) return;
    toast.error(lastError);
    clearError();
  }, [lastError, clearError]);

  useEffect(
    () =>
      updates?.subscribe((event) => {
        if (event === 'offline-ready') {
          toast.success(t('offlineReady'));
          return;
        }
        toast(t('updateAvailable'), {
          id: 'app-update',
          duration: Infinity,
          action: { label: t('reload'), onClick: () => void updates.apply() },
        });
      }),
    // t muda com o idioma; reinscrever só repetiria avisos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [updates],
  );

  return (
    <>
      {project ? <Workspace dark={dark} /> : <Home />}
      <Toaster theme={dark ? 'dark' : 'light'} position="bottom-right" richColors />
    </>
  );
}

export function CapivaTeXApp({ platform }: { platform: Platform }) {
  return (
    <AppStoreProvider platform={platform}>
      <Shell updates={platform.updates} />
    </AppStoreProvider>
  );
}
