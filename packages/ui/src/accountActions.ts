import { Vault, type Platform } from 'capivatex-core';
import {
  buildAuthRequest,
  exchangeCode,
  parseRedirect,
  type GitCredentials,
  type OAuthClient,
  type TokenSet,
} from 'capivatex-sync';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export const ACCOUNT_IDS = ['drive', 'github', 'onedrive', 'overleaf'] as const;
export type AccountId = (typeof ACCOUNT_IDS)[number];

/** Credencial guardada no cofre: tokens OAuth ou um token de acesso colado pelo usuário. */
export interface StoredAccount extends TokenSet {
  /** Nome para exibir (ex.: usuário do GitHub). */
  label?: string;
  connectedAt: number;
}

export interface VaultState {
  /** Já existe um cofre neste aparelho. */
  exists: boolean;
  unlocked: boolean;
  busy: AccountId | 'vault' | null;
  /** Rótulo de cada conta conectada (null = desconectada). Só vale com o cofre aberto. */
  accounts: Record<AccountId, string | null>;
}

export const INITIAL_VAULT: VaultState = {
  exists: false,
  unlocked: false,
  busy: null,
  accounts: { drive: null, github: null, onedrive: null, overleaf: null },
};

export interface AccountActions {
  vaultCreate(password: string): Promise<boolean>;
  vaultUnlock(password: string): Promise<boolean>;
  vaultLock(): void;
  vaultChangePassword(current: string, next: string): Promise<boolean>;
  /** Esqueceu a senha: apaga o cofre e todas as contas guardadas nele. */
  vaultReset(): void;
  /** Token guardado de uma conta (só com o cofre aberto). */
  accountToken(id: AccountId): StoredAccount | undefined;
  /** Grava um token colado pelo usuário (GitHub, Overleaf, OneDrive). */
  accountSaveToken(id: AccountId, token: string, label?: string): Promise<boolean>;
  accountDisconnect(id: AccountId): Promise<void>;
  /** Há client ID para o login OAuth deste serviço? */
  accountConfigured(id: 'github' | 'onedrive'): boolean;
  accountConnect(id: 'github' | 'onedrive'): Promise<void>;
  /** Credenciais Git de uma conta salva para o host do remoto (ou null). */
  accountGitCredentials(remote: string | null): GitCredentials | null;
}

/** Aquele que antes ficava em texto puro no localStorage; migrado ao abrir o cofre. */
const LEGACY_DRIVE_TOKENS = 'capivatex.drive.tokens.v1';
/** Tokens estáticos (sem expiração): data absurdamente distante, válida em JSON. */
export const STATIC_EXPIRY = 8.64e15;

export const OAUTH_SERVICES = {
  github: {
    label: 'GitHub',
    authUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    scope: 'repo',
  },
  onedrive: {
    label: 'OneDrive',
    authUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scope: 'Files.ReadWrite offline_access',
  },
} as const;

const GIT_HOSTS: Record<string, { account: AccountId; username?: string }> = {
  'github.com': { account: 'github' },
  'git.overleaf.com': { account: 'overleaf', username: 'git' },
};

export function createAccountActions(
  platform: Platform,
  vault: Vault,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): AccountActions {
  const fetchFn = platform.httpFetch ?? ((url, init) => globalThis.fetch(url, init));
  const patch = (p: Partial<VaultState>) => set({ vault: { ...get().vault, ...p } });

  const snapshot = (): Pick<VaultState, 'exists' | 'unlocked' | 'accounts'> => ({
    exists: vault.exists(),
    unlocked: vault.unlocked,
    accounts: Object.fromEntries(
      ACCOUNT_IDS.map((id) => {
        const account = vault.get<StoredAccount>(id);
        return [id, account ? (account.label ?? 'conectado') : null];
      }),
    ) as VaultState['accounts'],
  });

  /** Leva para dentro do cofre o que o app antigo guardava em texto puro. */
  const migrateLegacy = async (): Promise<void> => {
    try {
      const raw = globalThis.localStorage?.getItem(LEGACY_DRIVE_TOKENS);
      if (!raw) return;
      const tokens = JSON.parse(raw) as TokenSet;
      if (tokens.accessToken && !vault.get('drive')) {
        await vault.set('drive', { ...tokens, connectedAt: Date.now() });
      }
      globalThis.localStorage?.removeItem(LEGACY_DRIVE_TOKENS);
    } catch {
      // Sem migração: o usuário só reconecta o Drive.
    } finally {
      // Nunca deixa tokens em texto puro, mesmo que a entrada esteja corrompida.
      globalThis.localStorage?.removeItem(LEGACY_DRIVE_TOKENS);
    }
  };

  const afterChange = () => {
    patch(snapshot());
    // Drive e Git passam a enxergar (ou deixam de enxergar) as contas do cofre.
    get().loadDrive();
    get().loadApp();
    void get().loadGit();
  };

  const guarded = async (task: () => Promise<void>, busy: VaultState['busy']): Promise<boolean> => {
    patch({ busy });
    try {
      await task();
      return true;
    } catch (err) {
      fail(err);
      return false;
    } finally {
      patch({ busy: null });
    }
  };

  const oauthClient = (id: 'github' | 'onedrive'): OAuthClient | null => {
    const clientId = get().settings[id === 'github' ? 'githubClientId' : 'onedriveClientId'].trim();
    if (!clientId) return null;
    const { authUrl, tokenUrl } = OAUTH_SERVICES[id];
    return { clientId, authUrl, tokenUrl };
  };

  const save = async (id: AccountId, account: StoredAccount): Promise<void> => {
    await vault.set(id, account);
  };

  return {
    async vaultCreate(password) {
      const ok = await guarded(async () => {
        await vault.create(password);
        await migrateLegacy();
      }, 'vault');
      if (ok) afterChange();
      return ok;
    },

    async vaultUnlock(password) {
      const ok = await guarded(async () => {
        await vault.unlock(password);
        await migrateLegacy();
      }, 'vault');
      if (ok) afterChange();
      return ok;
    },

    vaultLock() {
      vault.lock();
      // Trancado = nenhum segredo utilizável, inclusive o token digitado no diálogo do Git.
      get().setGitCredentials(null);
      afterChange();
    },

    async vaultChangePassword(current, next) {
      const ok = await guarded(() => vault.changePassword(current, next), 'vault');
      if (ok) set({ lastNotice: '✓ Senha mestra alterada' });
      return ok;
    },

    vaultReset() {
      vault.reset();
      afterChange();
    },

    accountToken: (id) => vault.get<StoredAccount>(id),

    async accountSaveToken(id, token, label) {
      const value = token.trim();
      if (!value) return false;
      const ok = await guarded(async () => {
        await save(id, {
          accessToken: value,
          expiresAt: STATIC_EXPIRY,
          label: label?.trim() || undefined,
          connectedAt: Date.now(),
        });
      }, id);
      if (ok) afterChange();
      return ok;
    },

    async accountDisconnect(id) {
      await guarded(() => vault.remove(id), id);
      afterChange();
    },

    accountConfigured: (id) => oauthClient(id) !== null,

    async accountConnect(id) {
      const client = oauthClient(id);
      const oauth = platform.oauth;
      if (!client || !oauth) {
        fail(new Error(`Informe o client ID do ${OAUTH_SERVICES[id].label} primeiro.`));
        return;
      }
      const ok = await guarded(async () => {
        const redirectUri = await oauth.prepare();
        const request = await buildAuthRequest(client, redirectUri, OAUTH_SERVICES[id].scope);
        const code = parseRedirect(await oauth.authorize(request.url), request.state);
        const tokens = await exchangeCode(fetchFn, client, code, request.verifier, redirectUri);
        await save(id, {
          ...tokens,
          // O GitHub não expira o token e não devolve expires_in.
          expiresAt: id === 'github' ? STATIC_EXPIRY : tokens.expiresAt,
          connectedAt: Date.now(),
        });
      }, id);
      if (ok) afterChange();
    },

    accountGitCredentials(remote) {
      if (!remote || !vault.unlocked) return null;
      let host: string;
      try {
        const url = new URL(remote);
        // Só HTTPS na porta padrão: o token nunca vai em texto puro nem para outra porta.
        if (url.protocol !== 'https:' || url.port !== '') return null;
        host = url.hostname.toLowerCase();
      } catch {
        return null;
      }
      const rule = GIT_HOSTS[host];
      const account = rule ? vault.get<StoredAccount>(rule.account) : undefined;
      if (!rule || !account) return null;
      return { username: rule.username, token: account.accessToken };
    },
  };
}
