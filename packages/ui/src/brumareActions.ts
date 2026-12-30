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
  const web = (): boolean => platform.kind === 'web' && typeof indexedDB !== 'undefined';
  const bridge = platform.brumare;
  const available = (): boolean => web() || !!bridge;
  let running = false;
  /** Desktop: o Rust já gravou a figura; aqui só atualiza a árvore e avisa. */
  const received = async (e: { project: string; root: string; name: string }): Promise<void> => {
    if (get().project?.root === e.root) {
      await get().reloadFromDisk();
      await get().refreshProjectIndex();
    }
    set({ lastNotice: `BrUMaRe → ${e.name}` });
  };
  /** Relê do disco a árvore, os arquivos abertos sem edição e o índice (\brumare{…} citados). */
  const refreshAll = async (): Promise<void> => {
    if (!get().project) return;
    await get().reloadFromDisk();
    await get().refreshProjectIndex();
  };
  const publishDesktop = async (): Promise<void> => {
    if (!bridge) return;
    if (get().projects.length === 0) await get().loadProjects();
    const open = get().project;
    await bridge.publish(
      get().projects.map((p) => ({
        name: p.name,
        root: p.root,
        cited: open && open.root === p.root ? get().projectIndex.brumareCited : [],
      })),
    );
  };
  const sync = async (): Promise<void> => {
    if (!available() || running) return;
    if (!web()) {
      running = true;
      try {
        await publishDesktop();
      } catch (e) {
        fail(e);
      } finally {
        running = false;
      }
      return;
    }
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
          await get().reloadFromDisk();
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
      if (bridge) {
        const on = (): void => {
          void sync();
          void refreshAll();
        };
        window.addEventListener('focus', on);
        let off: (() => void) | undefined;
        let closed = false;
        void bridge.onReceived((e) => void received(e)).then((u) => (closed ? u() : (off = u)));
        void sync();
        return () => {
          closed = true;
          off?.();
          window.removeEventListener('focus', on);
        };
      }
      if (!web() || typeof BroadcastChannel === 'undefined') return () => undefined;
      const channel = new BroadcastChannel(INBOX_CHANNEL);
      const on = (): void => {
        void sync();
        void refreshAll();
      };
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
