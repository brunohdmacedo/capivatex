import { TRASH_MS, type Platform, type TrashedProject } from 'capivatex-core';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export interface TrashState {
  items: TrashedProject[];
}
export const INITIAL_TRASH: TrashState = { items: [] };

export interface TrashActions {
  /** Lê a lixeira e apaga de vez o que passou de 30 dias. */
  trashLoad(): Promise<void>;
  /** Move o projeto para a lixeira (30 dias). Se estiver aberto, fecha antes. */
  trashProject(root: string): Promise<boolean>;
  trashRestore(id: string): Promise<boolean>;
  trashPurge(id: string): Promise<boolean>;
  trashEmpty(): Promise<void>;
}

export function createTrashActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): TrashActions {
  const reload = async (): Promise<void> => {
    const all = await platform.fs.listTrash();
    const limit = Date.now() - TRASH_MS;
    const expired = all.filter((p) => p.deletedMs < limit);
    for (const p of expired) await platform.fs.purgeTrashed(p.id).catch(() => undefined);
    set({ trash: { items: all.filter((p) => p.deletedMs >= limit) } });
  };
  return {
    async trashLoad() {
      try {
        await reload();
      } catch (e) {
        fail(e);
      }
    },
    async trashProject(root) {
      try {
        if (get().project?.root === root) await get().closeProject();
        await platform.fs.trashProject(root);
        await get().loadProjects();
        await reload();
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    async trashRestore(id) {
      try {
        await platform.fs.restoreProject(id);
        await get().loadProjects();
        await reload();
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    async trashPurge(id) {
      try {
        await platform.fs.purgeTrashed(id);
        await reload();
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    async trashEmpty() {
      try {
        for (const p of get().trash.items) await platform.fs.purgeTrashed(p.id);
        await reload();
      } catch (e) {
        fail(e);
      }
    },
  };
}
