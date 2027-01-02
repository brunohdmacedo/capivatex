import { Buffer } from 'buffer';
import git, { type HttpClient } from 'isomorphic-git';
import type { RawFs } from 'capivatex-core';
import { gitFs } from './gitFs';

// O isomorphic-git usa `Buffer` (Node); no navegador e no WebView é o polyfill.
const scope = globalThis as { Buffer?: typeof Buffer };
scope.Buffer ??= Buffer;

const DIR = '/';
const REMOTE = 'origin';
const DEFAULT_BRANCH = 'main';

export interface GitAuthor {
  name: string;
  email: string;
}

export type GitChangeKind = 'added' | 'modified' | 'deleted';

export interface GitChange {
  path: string;
  change: GitChangeKind;
}

export interface GitCommitInfo {
  oid: string;
  message: string;
  author: string;
  /** Segundos desde 1970. */
  timestamp: number;
}

/** Credencial HTTPS: token de acesso (GitHub, GitLab, Overleaf...). Nunca é gravada. */
export interface GitCredentials {
  username?: string;
  token: string;
}

export interface GitEnvironment {
  raw: RawFs;
  http: HttpClient;
  /** Proxy CORS (só web). O token passa por ele: só use um proxy de confiança. */
  corsProxy?: string;
  /** Só para testes com servidor local: aceita remotos http://. Nunca ligue no app. */
  allowInsecureRemote?: boolean;
}

/** Mensagens legíveis para os erros esperados do isomorphic-git. */
export function describeGitError(err: unknown): string {
  const text = describeCore(err);
  const detail = (err instanceof Error ? err.message : '').match(/\[local [^\]]*\]/)?.[0];
  return detail && !text.includes(detail) ? `${text} ${detail}` : text;
}

function describeCore(err: unknown): string {
  const code = (err as { code?: string })?.code;
  const message = err instanceof Error ? err.message : String(err);
  switch (code) {
    case 'MergeConflictError':
      return 'O remoto tem alterações que conflitam com as suas nos mesmos trechos. Resolva no Git e tente de novo.';
    case 'MergeNotSupportedError':
      return 'Mesclagem não suportada para estas alterações. Resolva no Git e tente de novo.';
    case 'CheckoutConflictError':
      return 'Arquivos locais seriam sobrescritos pelo remoto. Faça um commit (ou mova-os) e tente de novo.';
    case 'PushRejectedError':
      return 'O remoto tem commits que você não tem. Puxe (pull) antes de enviar.';
    case 'HttpError':
      return /401|403/.test(message)
        ? 'Acesso negado pelo servidor Git. Confira o usuário e o token.'
        : `Erro HTTP do servidor Git: ${message}`;
    case 'UserCanceledError':
      return 'Acesso negado pelo servidor Git. Confira o usuário e o token.';
    default:
      if (/wrong branch/i.test(message))
        return 'O Overleaf recusou o envio: o histórico daqui não continua o do projeto dele. Ao vincular, marque "Substituir o conteúdo…" ou puxe (pull) antes de enviar.';
      return /Failed to fetch|NetworkError|Load failed/i.test(message)
        ? 'Não foi possível contatar o servidor Git (rede, CORS ou proxy).'
        : message;
  }
}

/** Só HTTPS, sem usuário/senha embutidos no endereço (iriam parar em texto claro no .git/config). */
export function assertSafeRemote(url: string, allowInsecure = false): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Endereço inválido: use um endereço HTTPS (SSH não é suportado).');
  }
  if (parsed.protocol !== 'https:' && !(allowInsecure && parsed.protocol === 'http:'))
    throw new Error('Use um endereço HTTPS (SSH não é suportado).');
  if (parsed.username || parsed.password) {
    throw new Error('Não coloque usuário ou token no endereço; use o campo de token.');
  }
}

/** Host que receberá o token (mostrado ao usuário antes do push/pull). */
export function remoteHost(url: string | null): string | null {
  try {
    return url ? new URL(url).host : null;
  } catch {
    return null;
  }
}

/** Operações Git de um projeto, sobre o `RawFs` (web e desktop usam o mesmo código). */
export class GitRepo {
  private readonly fs: ReturnType<typeof gitFs>;

  constructor(
    private readonly env: GitEnvironment,
    private readonly root: string,
  ) {
    this.fs = gitFs(env.raw, root);
  }

  private get base() {
    return { fs: this.fs, dir: DIR };
  }

  private auth(credentials: GitCredentials) {
    return {
      http: this.env.http,
      corsProxy: this.env.corsProxy || undefined,
      onAuth: () =>
        credentials.username
          ? { username: credentials.username, password: credentials.token }
          : { username: credentials.token, password: 'x-oauth-basic' },
      // Sem isso o isomorphic-git perguntaria de novo em laço.
      onAuthFailure: () => ({ cancel: true }),
    };
  }

  async isRepo(): Promise<boolean> {
    return (await this.env.raw.stat(this.root, '.git'))?.kind === 'dir';
  }

  async init(): Promise<void> {
    await git.init({ ...this.base, defaultBranch: DEFAULT_BRANCH });
    await this.excludeInternal();
  }

  /** `.capivatex` (build, marcador) nunca entra no Git: o `git` do sistema também precisa saber. */
  private async excludeInternal(): Promise<void> {
    const path = '.git/info/exclude';
    const current = (await this.env.raw.stat(this.root, path))
      ? new TextDecoder().decode(await this.env.raw.read(this.root, path))
      : '';
    if (current.split('\n').includes('.capivatex/')) return;
    const text = `${current}${current && !current.endsWith('\n') ? '\n' : ''}.capivatex/\n`;
    await this.env.raw.write(this.root, path, new TextEncoder().encode(text));
  }

  async branch(): Promise<string> {
    return (await git.currentBranch({ ...this.base })) ?? DEFAULT_BRANCH;
  }

  /** Arquivos que diferem do último commit (respeita o .gitignore). */
  async status(): Promise<GitChange[]> {
    const matrix = await git.statusMatrix({ ...this.base });
    return matrix
      .filter(([, head, workdir, stage]) => head !== workdir || workdir !== stage)
      .map(([path, head, workdir]) => ({
        path,
        change: head === 0 ? 'added' : workdir === 0 ? 'deleted' : 'modified',
      }));
  }

  /** Registra todas as alterações num commit. Devolve null se não houver o que registrar. */
  async commitAll(message: string, author: GitAuthor): Promise<string | null> {
    await this.excludeInternal();
    const changes = await this.status();
    if (changes.length === 0) return null;
    for (const { path, change } of changes) {
      if (change === 'deleted') await git.remove({ ...this.base, filepath: path });
      else await git.add({ ...this.base, filepath: path });
    }
    return git.commit({ ...this.base, message: message.trim() || 'Atualização', author });
  }

  async hasCommits(): Promise<boolean> {
    try {
      await git.resolveRef({ ...this.base, ref: 'HEAD' });
      return true;
    } catch {
      return false;
    }
  }

  async log(depth = 50): Promise<GitCommitInfo[]> {
    if (!(await this.hasCommits())) return [];
    const entries = await git.log({ ...this.base, depth });
    return entries.map(({ oid, commit }) => ({
      oid,
      message: commit.message.trim(),
      author: commit.author.name,
      timestamp: commit.author.timestamp,
    }));
  }

  /** Arquivos alterados por um commit em relação ao anterior. */
  async filesChangedIn(oid: string): Promise<string[]> {
    const { commit } = await git.readCommit({ ...this.base, oid });
    const parent = commit.parent[0];
    const trees = [git.TREE({ ref: oid }), ...(parent ? [git.TREE({ ref: parent })] : [])];
    const changed = await git.walk({
      ...this.base,
      trees,
      map: async (path, [current, previous]) => {
        if (path === '.') return undefined;
        const type = (await current?.type()) ?? (await previous?.type());
        if (type === 'tree') return undefined;
        const [a, b] = await Promise.all([current?.oid(), previous?.oid()]);
        return a !== b ? path : undefined;
      },
    });
    return (changed as (string | undefined)[]).filter((p): p is string => !!p);
  }

  /** Devolve um arquivo à versão de um commit (o editor recarrega depois). */
  async restoreFile(oid: string, path: string): Promise<void> {
    const { blob } = await git.readBlob({ ...this.base, oid, filepath: path });
    await this.env.raw.write(this.root, path, blob);
  }

  async remoteUrl(): Promise<string | null> {
    const remotes = await git.listRemotes({ ...this.base });
    return remotes.find((r) => r.remote === REMOTE)?.url ?? null;
  }

  async setRemoteUrl(url: string): Promise<void> {
    const trimmed = url.trim();
    assertSafeRemote(trimmed);
    await git.addRemote({ ...this.base, remote: REMOTE, url: trimmed, force: true });
  }

  /** O remoto vem do `.git/config`, que pode ter vindo de um ZIP alheio: revalida antes de mandar o token. */
  private async checkedRemote(): Promise<void> {
    const url = await this.remoteUrl();
    if (!url) throw new Error('Defina o repositório remoto.');
    assertSafeRemote(url, this.env.allowInsecureRemote);
  }

  /** Baixa um repositório para a pasta (que deve estar vazia); o remoto vira `origin`. */
  async clone(url: string, credentials: GitCredentials): Promise<void> {
    const trimmed = url.trim();
    assertSafeRemote(trimmed, this.env.allowInsecureRemote);
    await git.clone({
      ...this.base,
      ...this.auth(credentials),
      url: trimmed,
      remote: REMOTE,
      singleBranch: true,
    });
    await this.excludeInternal();
  }

  /** O Overleaf só sincroniza o ramo `master`; nos demais remotos o ramo remoto tem o nome do local. */
  async remoteBranch(): Promise<string> {
    return remoteHost(await this.remoteUrl()) === 'git.overleaf.com'
      ? 'master'
      : await this.branch();
  }

  /** Usa `master` como ramo local (o ramo do Overleaf), renomeando o atual se já houver commits. */
  async useMasterBranch(): Promise<void> {
    const current = await this.branch();
    if (current === 'master') return;
    if (await this.hasCommits()) {
      await git.renameBranch({ ...this.base, oldref: current, ref: 'master', checkout: true });
    } else {
      await git.writeRef({
        ...this.base,
        ref: 'HEAD',
        value: 'refs/heads/master',
        symbolic: true,
        force: true,
      });
    }
  }

  /** Busca um ramo do remoto. Devolve null se o remoto estiver vazio ou não tiver o ramo (projeto novo). */
  private async fetchHead(credentials: GitCredentials, ref: string): Promise<string | null> {
    try {
      const fetched = await git.fetch({
        ...this.base,
        ...this.auth(credentials),
        remote: REMOTE,
        ref,
        remoteRef: ref, // nome do ramo NO remoto (sem isso o isomorphic-git procura o HEAD do remoto)
        singleBranch: true,
      });
      return fetched.fetchHead ?? null;
    } catch (err) {
      // Servidores que não anunciam o HEAD (ex.: Overleaf) fazem o isomorphic-git falhar com
      // "Could not find HEAD" DEPOIS de baixar e registrar o ramo pedido: lê o ramo remoto gravado.
      try {
        return await git.resolveRef({ ...this.base, ref: `refs/remotes/${REMOTE}/${ref}` });
      } catch {
        // não há o ramo: o remoto está vazio (projeto novo)
      }
      if (
        (err as { code?: string }).code === 'NotFoundError' ||
        /Could not find/i.test(String(err))
      )
        return null;
      throw err;
    }
  }

  /**
   * `replace`: o conteúdo local passa a ser o do remoto, SEM push forçado (o Overleaf recusa `force`
   * com "wrong branch"). Busca o remoto e cria um commit novo, com a árvore local, por cima do
   * histórico dele; o envio seguinte é um avanço normal. O histórico local anterior não vai junto.
   */
  async push(credentials: GitCredentials, options: { replace?: boolean } = {}): Promise<void> {
    await this.checkedRemote();
    const ref = await this.branch();
    const remoteRef = await this.remoteBranch();
    const short = (oid: string | null | undefined) => (oid ? oid.slice(0, 7) : 'nenhum');
    let theirs: string | null = null;
    let sent = '';
    try {
      // Sempre busca antes: assim o envio parte do que o servidor tem agora (e o diagnóstico é real).
      theirs = await this.fetchHead(credentials, remoteRef);
      let mine = await git.resolveRef({ ...this.base, ref });
      if (options.replace && theirs) {
        const ahead = await git.isDescendent({ ...this.base, oid: mine, ancestor: theirs });
        if (!ahead) {
          const { commit } = await git.readCommit({ ...this.base, oid: mine });
          mine = await git.commit({
            ...this.base,
            ref,
            tree: commit.tree,
            parent: [theirs],
            message: 'Substitui pelo conteúdo do CapivaTeX',
            author: { name: commit.author.name, email: commit.author.email },
          });
        }
      }
      sent = mine;
      const result = await git.push({
        ...this.base,
        ...this.auth(credentials),
        remote: REMOTE,
        ref,
        remoteRef,
      });
      if (!result.ok) throw new Error(result.error ?? 'O servidor recusou o envio.');
    } catch (err) {
      // Anexa o estado do envio: ajuda a entender recusas do servidor (ex.: Overleaf).
      const detail = `[local ${ref} ${short(sent)} → remoto ${remoteRef} ${short(theirs)}; substituir: ${options.replace ? 'sim' : 'não'}]`;
      const wrapped = new Error(`${(err as Error).message} ${detail}`);
      wrapped.name = (err as Error).name;
      (wrapped as { code?: string }).code = (err as { code?: string }).code;
      throw wrapped;
    }
  }

  /**
   * Busca e mescla o remoto. Exige o projeto sem alterações pendentes (faça commit antes),
   * para nada ser sobrescrito. Num repositório ainda sem commits, só baixa o remoto se não
   * houver conflito com arquivos locais.
   */
  async pull(credentials: GitCredentials, author: GitAuthor): Promise<void> {
    await this.checkedRemote();
    const ref = await this.branch();
    const hasLocal = await this.hasCommits();
    if (hasLocal && (await this.status()).length > 0) {
      throw new Error('Há alterações sem commit. Faça um commit antes de puxar.');
    }
    const theirsBranch = await this.remoteBranch();
    const fetchHead = await this.fetchHead(credentials, theirsBranch);
    if (!fetchHead) return; // remoto vazio ou ainda sem o ramo
    if (!hasLocal) {
      await git.writeRef({
        ...this.base,
        ref: `refs/heads/${ref}`,
        value: fetchHead,
        force: true,
      });
      await git.checkout({ ...this.base, ref });
      return;
    }
    await git.merge({
      ...this.base,
      ours: ref,
      theirs: `${REMOTE}/${theirsBranch}`,
      author,
      message: `Mescla ${REMOTE}/${theirsBranch}`,
    });
    await git.checkout({ ...this.base, ref });
  }
}
