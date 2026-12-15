import { BusyTexCompiler } from 'capivatex-compiler';
import { StoreFs, StoreRawFs, type Platform } from 'capivatex-core';
import { webOAuth } from './oauth';
import { openProjectStore, requestPersistence, type StorageKind } from './storage';
import { registerAppUpdates } from './updates';

/** Onde ficam os assets do motor (`pnpm fetch:busytex`); pode apontar para outro caminho no deploy. */
const BUSYTEX_BASE = import.meta.env.VITE_BUSYTEX_BASE ?? `${import.meta.env.BASE_URL}busytex`;

export interface WebPlatform extends Platform {
  storage: StorageKind;
}

/** Na web, "salvar" é um download comum. */
async function downloadFile(name: string, data: Uint8Array, mime: string): Promise<boolean> {
  const url = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type: mime }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  // Revogar já pode cancelar o download em alguns navegadores.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

const BUILD_CONFIG = {
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID,
  googleClientSecret: import.meta.env.VITE_GOOGLE_CLIENT_SECRET,
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
};

export async function createWebPlatform(): Promise<WebPlatform> {
  const { store, kind } = await openProjectStore();
  const fs = new StoreFs(store);
  void requestPersistence();
  return {
    kind: 'web',
    fs,
    compiler: new BusyTexCompiler({ fs, basePath: BUSYTEX_BASE }),
    storage: kind,
    raw: new StoreRawFs(store),
    oauth: webOAuth,
    openExternal: async (url) => void window.open(url, '_blank', 'noopener,noreferrer'),
    postForm(action, fields) {
      const form = Object.assign(document.createElement('form'), {
        method: 'POST',
        action,
        target: '_blank',
        hidden: true,
      });
      for (const [name, value] of Object.entries(fields)) {
        form.append(
          Object.assign(document.createElement('input'), { type: 'hidden', name, value }),
        );
      }
      document.body.append(form);
      form.submit();
      form.remove();
    },
    config: BUILD_CONFIG,
    saveFile: downloadFile,
    // Em desenvolvimento não há service worker (devOptions desligado).
    updates: import.meta.env.PROD ? registerAppUpdates() : undefined,
  };
}
