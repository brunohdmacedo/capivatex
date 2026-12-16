import type { Platform } from 'capivatex-core';
import { describeGitError, GitRepo, httpClient, remoteHost } from 'capivatex-sync';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

/** Intervalo entre sincronizações automáticas com o Overleaf. */
export const OVERLEAF_SYNC_MS = 20_000;
const OVERLEAF_HOST = 'git.overleaf.com';
const AUTHOR = { name: 'CapivaTeX', email: 'capivatex@users.noreply.github.com' };

export type OverleafLiveStatus = 'off' | 'syncing' | 'ok' | 'error';

export interface OverleafLiveState {
  status: OverleafLiveStatus;
  /** Instante (ms) da última sincronização concluída. */
  lastSync: number | null;
  message: string | null;
}

export const INITIAL_OVERLEAF_LIVE: OverleafLiveState = {
  status: 'off',
  lastSync: null,
  message: null,
};

export interface OverleafLiveActions {
  /** Envia o que mudou aqui e traz o que mudou no Overleaf. Devolve se o projeto é do Overleaf. */
  overleafSyncNow(): Promise<boolean>;
  /** Liga a sincronização automática do projeto aberto; devolve a função que a desliga. */
  overleafLiveStart(): () => void;
}

/**
 * Sincronização contínua com o Overleaf pela integração Git oficial dele (recurso dos planos
 * pagos): a cada poucos segundos e ao salvar, commit → pull → push. O Overleaf não tem API
 * pública de edição em tempo real; isto é o mais perto disso que ele permite.
 */
export function createOverleafLiveActions(
  platform: Platform,
  set: Set,
  get: Get,
): OverleafLiveActions {
  const fetchFn = platform.httpFetch ?? ((url, init) => globalThis.fetch(url, init));
  const patch = (p: Partial<OverleafLiveState>) =>
    set({ overleafLive: { ...get().overleafLive, ...p } });
  let running = false;

  /** Mostra no editor o que veio do Overleaf, sem tocar em arquivos com edição não salva. */
  const reloadOpenDocs = async (): Promise<void> => {
    const { project, docs } = get();
    if (!project) return;
    const fresh: Record<string, string> = {};
    for (const [path, doc] of Object.entries(docs)) {
      if (doc.dirty) continue;
      try {
        const disk = await platform.fs.readText(project.root, path);
        if (disk !== doc.content) fresh[path] = disk;
      } catch {
        // Arquivo removido no Overleaf: o texto aberto fica até o usuário fechar.
      }
    }
    const current = get().docs;
    const next = { ...current };
    let changed = false;
    for (const [path, content] of Object.entries(fresh)) {
      const doc = current[path];
      if (doc && !doc.dirty && doc.content === docs[path]?.content) {
        next[path] = { content, dirty: false };
        changed = true;
      }
    }
    if (changed) set({ docs: next, docsEpoch: get().docsEpoch + 1 });
  };

  const syncNow = async (): Promise<boolean> => {
    const { project } = get();
    if (!project || !platform.raw || running) return false;
    const proxy = platform.kind === 'web' ? get().settings.gitCorsProxy.trim() : '';
    if (platform.kind === 'web' && !proxy) return false;
    const repo = new GitRepo(
      { raw: platform.raw, http: httpClient(fetchFn), corsProxy: proxy || undefined },
      project.root,
    );
    try {
      if (!(await repo.isRepo())) return false;
      const url = await repo.remoteUrl();
      if (remoteHost(url) !== OVERLEAF_HOST || !url) return false;
      const credentials = get().accountGitCredentials(url);
      if (!credentials) {
        patch({ status: 'error', message: 'Conecte e desbloqueie a conta do Overleaf.' });
        return true;
      }
      running = true;
      patch({ status: 'syncing', message: null });
      // O que está salvo no disco entra no commit; o texto ainda não salvo vai no próximo ciclo.
      await get().saveAll();
      if ((await repo.status()).length > 0) await repo.commitAll('CapivaTeX: alterações', AUTHOR);
      await repo.pull(credentials, AUTHOR);
      await repo.push(credentials);
      await get().refreshTree();
      await reloadOpenDocs();
      patch({ status: 'ok', lastSync: Date.now(), message: null });
    } catch (err) {
      patch({ status: 'error', message: describeGitError(err) });
    } finally {
      running = false;
    }
    return true;
  };

  return {
    overleafSyncNow: syncNow,
    overleafLiveStart() {
      patch({ status: 'off', message: null });
      void syncNow();
      const timer = setInterval(() => void syncNow(), OVERLEAF_SYNC_MS);
      return () => {
        clearInterval(timer);
        patch({ status: 'off', message: null });
      };
    },
  };
}
