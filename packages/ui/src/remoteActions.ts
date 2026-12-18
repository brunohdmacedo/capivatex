import type { Platform } from 'capivatex-core';
import {
  describeGitError,
  GitRepo,
  httpClient,
  listGithubRepos,
  overleafGitUrl,
  parseOverleafProject,
  sanitizeOverleafList,
  uniqueProjectName,
  type GithubRepo,
  type OverleafProject,
} from 'capivatex-sync';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

const OVERLEAF_KEY = 'capivatex.overleaf.projects.v1';

export interface RemoteState {
  github: {
    status: 'idle' | 'loading' | 'ready' | 'error';
    repos: GithubRepo[];
    error: string | null;
  };
  overleaf: OverleafProject[];
  /** Nome do que está sendo baixado agora. */
  cloning: string | null;
}

function loadOverleaf(): OverleafProject[] {
  try {
    return sanitizeOverleafList(JSON.parse(localStorage.getItem(OVERLEAF_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

export const INITIAL_REMOTE: RemoteState = {
  github: { status: 'idle', repos: [], error: null },
  overleaf: [],
  cloning: null,
};

export interface RemoteActions {
  /** Lê da conta GitHub salva a lista de repositórios (inclui os privados que o token alcança). */
  remoteLoadGithub(): Promise<void>;
  remoteLoadOverleaf(): void;
  /** Guarda um projeto do Overleaf a partir do link/ID; devolve se foi aceito. */
  remoteAddOverleaf(input: string, name: string): boolean;
  remoteRemoveOverleaf(id: string): void;
  /** Baixa o repositório para um projeto novo e o abre. */
  remoteClone(url: string, name: string): Promise<boolean>;
}

export function createRemoteActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): RemoteActions {
  const fetchFn = platform.httpFetch ?? ((url, init) => globalThis.fetch(url, init));
  const patch = (p: Partial<RemoteState>) => set({ remote: { ...get().remote, ...p } });
  const saveOverleaf = (list: OverleafProject[]) => {
    localStorage.setItem(OVERLEAF_KEY, JSON.stringify(list));
    patch({ overleaf: list });
  };

  return {
    async remoteLoadGithub() {
      const account = get().accountToken('github');
      if (!account) {
        patch({
          github: {
            status: 'error',
            repos: [],
            error: 'Conecte (e desbloqueie) a conta do GitHub na página de Contas.',
          },
        });
        return;
      }
      patch({ github: { status: 'loading', repos: [], error: null } });
      try {
        const repos = await listGithubRepos(account.accessToken, fetchFn);
        patch({ github: { status: 'ready', repos, error: null } });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        patch({ github: { status: 'error', repos: [], error: message } });
      }
    },

    remoteLoadOverleaf() {
      patch({ overleaf: loadOverleaf() });
    },

    remoteAddOverleaf(input, name) {
      const id = parseOverleafProject(input);
      if (!id) {
        fail(new Error('Link ou código de projeto do Overleaf inválido.'));
        return false;
      }
      const rest = get().remote.overleaf.filter((p) => p.id !== id);
      saveOverleaf([{ id, name: name.trim().slice(0, 80) || id }, ...rest]);
      return true;
    },

    remoteRemoveOverleaf(id) {
      saveOverleaf(get().remote.overleaf.filter((p) => p.id !== id));
    },

    async remoteClone(url, name) {
      if (get().remote.cloning || !platform.raw) return false;
      patch({ cloning: name });
      try {
        // Falha cedo se o token do serviço não está disponível, antes de criar o projeto.
        const credentials = get().accountGitCredentials(url);
        if (!credentials) {
          throw new Error('Conecte e desbloqueie a conta deste serviço na página de Contas.');
        }
        const proxy = platform.kind === 'web' ? get().settings.gitCorsProxy.trim() : '';
        if (platform.kind === 'web' && !proxy) {
          throw new Error(
            'No navegador, baixar repositórios exige um proxy CORS HTTPS (Git > configurações). No aplicativo desktop não precisa.',
          );
        }
        if (proxy && !/^https:\/\//i.test(proxy))
          throw new Error('O proxy CORS precisa ser HTTPS.');
        const project = await platform.fs.createProject(
          uniqueProjectName(
            name,
            get().projects.map((p) => p.name),
          ),
          [],
        );
        try {
          const repo = new GitRepo(
            { raw: platform.raw, http: httpClient(fetchFn), corsProxy: proxy || undefined },
            project.root,
          );
          await repo.clone(url, credentials);
        } catch (err) {
          // O app não apaga pastas de projeto sozinho: avisa que sobrou um projeto vazio.
          await get().loadProjects();
          throw new Error(
            `${describeGitError(err)} (o projeto vazio "${project.name}" foi criado e pode ser apagado.)`,
          );
        }
        await get().loadProjects();
        await get().openProject(project);
        return true;
      } catch (err) {
        fail(err);
        return false;
      } finally {
        patch({ cloning: null });
      }
    },
  };
}

export { overleafGitUrl };
