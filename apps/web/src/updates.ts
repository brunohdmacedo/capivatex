import type { AppUpdateEvent, AppUpdates } from 'capivatex-core';
import { registerSW } from 'virtual:pwa-register';

/** Service worker da PWA: guarda os eventos até a interface se inscrever. */
export function registerAppUpdates(): AppUpdates {
  const seen = new Set<AppUpdateEvent>();
  const listeners = new Set<(event: AppUpdateEvent) => void>();
  const emit = (event: AppUpdateEvent) => {
    seen.add(event);
    listeners.forEach((l) => l(event));
  };
  const update = registerSW({
    onNeedRefresh: () => emit('update-available'),
    onOfflineReady: () => emit('offline-ready'),
    onRegisterError: (error) =>
      console.error('CapivaTeX: falha ao registrar o service worker', error),
  });
  return {
    subscribe(listener) {
      listeners.add(listener);
      seen.forEach((event) => listener(event));
      return () => listeners.delete(listener);
    },
    apply: () => update(true),
  };
}
