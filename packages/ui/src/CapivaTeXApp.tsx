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

  // Ponte com o BrUMaRe: importa o que ele enviou e publica os projetos (e as citações do aberto).
  useEffect(() => brumareWatch(), [brumareWatch]);
  useEffect(() => {
    void brumareSync();
  }, [brumareSync, openRoot, brumareCited]);

  useEffect(() => {
    void detectEngines();
    void texInstallRefresh();
  }, [detectEngines, texInstallRefresh]);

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
