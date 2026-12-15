import type { Platform } from 'capivatex-core';
import {
  describeGitError,
  GitRepo,
  httpClient,
  type GitChange,
  type GitCommitInfo,
  type GitCredentials,
} from 'capivatex-sync';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export type GitBusy = 'load' | 'init' | 'commit' | 'push' | 'pull' | 'restore' | 'remote';

export interface GitState {
  isRepo: boolean;
  branch: string;
  changes: GitChange[];
  log: GitCommitInfo[];
  remote: string | null;
  busy: GitBusy | null;
  /** Há credenciais nesta sessão (o token nunca é gravado). */
  hasCredentials: boolean;
}

export const INITIAL_GIT: GitState = {
  isRepo: false,
  branch: 'main',
  changes: [],
  log: [],
  remote: null,
  busy: null,
  hasCredentials: false,
};

export interface GitActions {
  loadGit(): Promise<void>;
  gitInit(): Promise<void>;
  gitCommit(message: string): Promise<boolean>;
  gitSetRemote(url: string): Promise<void>;
  setGitCredentials(credentials: GitCredentials | null): void;
  gitPush(): Promise<void>;
  gitPull(): Promise<void>;
  gitRestore(oid: string, path: string): Promise<void>;
  /** Arquivos alterados por um commit (para o histórico). */
  gitFilesIn(oid: string): Promise<string[]>;
  /** Push/pull possíveis nesta plataforma (web: só com proxy CORS configurado). */
  gitCanSync(): boolean;
}

export function createGitActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): GitActions {
  let credentials: GitCredentials | null = null;
  const patch = (p: Partial<GitState>) => set({ git: { ...get().git, ...p } });

  const repo = (): GitRepo | null => {
    const project = get().project;
    if (!project || !platform.raw) return null;
    const fetchFn = platform.httpFetch ?? ((url, init) => globalThis.fetch(url, init));
    return new GitRepo(
      {
        raw: platform.raw,
        http: httpClient(fetchFn),
        corsProxy: platform.kind === 'web' ? get().settings.gitCorsProxy.trim() : undefined,
      },
      project.root,
    );
  };

  const author = () => {
    const { gitName, gitEmail } = get().settings;
    if (!gitName.trim() || !gitEmail.trim()) {
      throw new Error('Informe nome e e-mail do autor dos commits.');
    }
    return { name: gitName.trim(), email: gitEmail.trim() };
  };

  const refresh = async (r: GitRepo) => {
    if (!(await r.isRepo())) {
      patch({ ...INITIAL_GIT, hasCredentials: credentials !== null });
      return;
    }
    const [branch, changes, log, remote] = await Promise.all([
      r.branch(),
      r.status(),
      r.log(),
      r.remoteUrl(),
    ]);
    patch({
      isRepo: true,
      branch,
      changes,
      log,
      remote,
      hasCredentials: credentials !== null || get().accountGitCredentials(remote) !== null,
    });
  };

  /** Roda uma operação Git com indicador de ocupado e mensagens legíveis. */
  const run = async (
    busy: GitBusy,
    op: (r: GitRepo, isCurrent: () => boolean) => Promise<void>,
  ): Promise<boolean> => {
    const r = repo();
    if (!r || get().git.busy) return false;
    const root = get().project?.root;
    // Se o usuário trocar de projeto durante a operação, o resultado não vale para o novo.
    const isCurrent = () => get().project?.root === root;
    patch({ busy });
    try {
      // O Git lê do disco: grava antes o que está só no editor.
      await get().saveAll();
      await op(r, isCurrent);
      if (isCurrent()) await refresh(r);
      return true;
    } catch (err) {
      fail(new Error(describeGitError(err)));
      return false;
    } finally {
      patch({ busy: null });
      if (!isCurrent()) void get().loadGit();
    }
  };

  /**
   * Credenciais para o remoto *atual*: o endereço é lido do `.git/config` agora (pode ter mudado
   * desde a última atualização da tela) e a conta salva só vale para o host dele.
   */
  const needCredentials = async (r: GitRepo): Promise<GitCredentials> => {
    const found = credentials ?? get().accountGitCredentials(await r.remoteUrl());
    if (!found) throw new Error('Informe o token de acesso do repositório remoto.');
    const proxy = platform.kind === 'web' ? get().settings.gitCorsProxy.trim() : '';
    if (!credentials && proxy && !/^https:\/\//i.test(proxy)) {
      throw new Error('O proxy CORS precisa ser HTTPS para usar uma conta salva.');
    }
    return found;
  };

  return {
    loadGit: async () => {
      await run('load', async () => {});
    },
    gitInit: async () => {
      await run('init', (r) => r.init());
    },
    gitCommit: (message) =>
      run('commit', async (r) => {
        if (!(await r.commitAll(message, author()))) throw new Error('Nada para registrar.');
        set({ lastNotice: '✓ Commit' });
      }),
    gitSetRemote: async (url) => {
      await run('remote', (r) => r.setRemoteUrl(url));
    },
    setGitCredentials(next) {
      credentials = next && next.token.trim() ? { ...next, token: next.token.trim() } : null;
      patch({ hasCredentials: credentials !== null });
    },
    gitPush: async () => {
      await run('push', async (r) => {
        await r.push(await needCredentials(r));
        set({ lastNotice: '✓ Push' });
      });
    },
    gitPull: async () => {
      await run('pull', async (r, isCurrent) => {
        await r.pull(await needCredentials(r), author());
        if (isCurrent()) await get().reloadFromDisk();
        set({ lastNotice: '✓ Pull' });
      });
    },
    gitRestore: async (oid, path) => {
      await run('restore', async (r, isCurrent) => {
        await r.restoreFile(oid, path);
        if (isCurrent()) await get().reloadFromDisk();
      });
    },
    gitFilesIn: async (oid) => {
      try {
        return (await repo()?.filesChangedIn(oid)) ?? [];
      } catch (err) {
        fail(new Error(describeGitError(err)));
        return [];
      }
    },
    gitCanSync: () => platform.kind !== 'web' || get().settings.gitCorsProxy.trim() !== '',
  };
}
