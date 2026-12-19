import { type Platform } from 'capivatex-core';
import { drainInbox, INBOX_CHANNEL, publishProjects } from './brumareInbox';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export interface BrumareActions {
  /** Importa o que o BrUMaRe enviou e publica a lista de projetos para ele (só na web). */
  brumareSync(): Promise<void>;
  /** Liga os avisos do BrUMaRe (canal + foco da janela); devolve a função que desliga. */
  brumareWatch(): () => void;
}

export function createBrumareActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): BrumareActions {
  const available = (): boolean => platform.kind === 'web' && typeof indexedDB !== 'undefined';
  let running = false;
  const sync = async (): Promise<void> => {
    if (!available() || running) return;
    running = true;
    try {
      let { projects } = get();
      if (projects.length === 0) {
        await get().loadProjects();
        projects = get().projects;
      }
      const { saved, roots } = await drainInbox(platform, projects, get().project?.root ?? null);
      if (saved.length) {
        if (get().project && roots.has(get().project!.root)) {
          await get().refreshTree();
          await get().refreshProjectIndex();
        }
        set({
          lastNotice: `BrUMaRe → ${saved.length === 1 ? saved[0]! : `${saved.length} figuras`}`,
        });
      }
      const open = get().project;
      await publishProjects(
        get().projects,
        open ? { name: open.name, cited: get().projectIndex.brumareCited } : null,
      );
    } catch (e) {
      fail(e);
    } finally {
      running = false;
    }
  };
  return {
    brumareSync: sync,
    brumareWatch() {
      if (!available() || typeof BroadcastChannel === 'undefined') return () => undefined;
      const channel = new BroadcastChannel(INBOX_CHANNEL);
      const on = (): void => void sync();
      channel.onmessage = on;
      window.addEventListener('focus', on);
      void sync();
      return () => {
        channel.close();
        window.removeEventListener('focus', on);
      };
    },
  };
}
