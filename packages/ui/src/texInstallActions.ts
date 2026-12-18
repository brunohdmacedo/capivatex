import type { Platform, TexInstallProgress } from 'capivatex-core';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export interface TexInstallState {
  supported: boolean;
  installed: boolean;
  sizeMb: number;
  busy: boolean;
  progress: TexInstallProgress | null;
}

export const INITIAL_TEX_INSTALL: TexInstallState = {
  supported: false,
  installed: false,
  sizeMb: 0,
  busy: false,
  progress: null,
};

export interface TexInstallActions {
  texInstallRefresh(): Promise<void>;
  /** Baixa e instala o TinyTeX; ao final, procura os motores de novo. */
  texInstall(): Promise<boolean>;
  texRemove(): Promise<void>;
}

export function createTexInstallActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): TexInstallActions {
  const patch = (p: Partial<TexInstallState>) =>
    set({ texInstallState: { ...get().texInstallState, ...p } });
  const installer = platform.texInstaller;

  return {
    async texInstallRefresh() {
      if (!installer) return;
      try {
        const status = await installer.status();
        patch({ ...status });
      } catch (err) {
        fail(err);
      }
    },

    async texInstall() {
      if (!installer || get().texInstallState.busy) return false;
      patch({ busy: true, progress: { stage: 'download', percent: 0 } });
      try {
        await installer.install((progress) => patch({ progress }));
        await get().texInstallRefresh();
        await get().detectEngines();
        return true;
      } catch (err) {
        fail(err);
        return false;
      } finally {
        patch({ busy: false, progress: null });
      }
    },

    async texRemove() {
      if (!installer || get().texInstallState.busy) return;
      try {
        await installer.remove();
        await get().texInstallRefresh();
        await get().detectEngines();
      } catch (err) {
        fail(err);
      }
    },
  };
}
