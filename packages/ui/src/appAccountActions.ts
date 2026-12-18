import type { Platform, Vault } from 'capivatex-core';
import {
  AppAccountClient,
  type AppSession,
  type AppUser,
  type SocialProvider,
} from 'capivatex-sync';
import type { AppState, Settings } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export interface AppAccountState {
  /** Há servidor de contas configurado (build ou configurações)? */
  configured: boolean;
  user: AppUser | null;
  busy: 'auth' | 'sync' | null;
  lastSyncAt: number | null;
  /** O cadastro pediu confirmação por e-mail. */
  needsConfirmation: boolean;
}

export const INITIAL_APP_ACCOUNT: AppAccountState = {
  configured: false,
  user: null,
  busy: null,
  lastSyncAt: null,
  needsConfirmation: false,
};

export interface AppAccountActions {
  appConfigured(): boolean;
  /** Restaura a sessão guardada no cofre (chamado ao abrir/trancar o cofre). */
  loadApp(): void;
  appSignUp(email: string, password: string, name?: string): Promise<boolean>;
  appSignIn(email: string, password: string): Promise<boolean>;
  appSignInSocial(provider: SocialProvider): Promise<boolean>;
  appRecover(email: string): Promise<boolean>;
  appSignOut(): Promise<void>;
  appUpdateProfile(changes: { name?: string; password?: string }): Promise<boolean>;
  appSyncNow(): Promise<void>;
  /** Agenda o envio das preferências (chamado quando uma delas muda). */
  appScheduleSync(): void;
}

/** Preferências que acompanham a conta. Segredos e Client IDs nunca entram aqui. */
export const SYNCED_SETTINGS = [
  'theme',
  'fontSize',
  'locale',
  'viewMode',
  'autoCompile',
  'spellLang',
  'gitName',
  'gitEmail',
] as const satisfies readonly (keyof Settings)[];

const VAULT_KEY = 'app';
/** Instante (ms) da última edição local de uma preferência sincronizável. */
const CHANGED_KEY = 'capivatex.settings.changedAt.v1';
const PUSH_DEBOUNCE_MS = 1500;
const LOCKED = 'Desbloqueie o cofre (página Contas) antes de entrar na conta.';

export const pickSynced = (settings: Settings): Record<string, unknown> =>
  Object.fromEntries(SYNCED_SETTINGS.map((k) => [k, settings[k]]));

/** Aceita só chaves conhecidas e do tipo certo vindas do servidor (dado não confiável). */
export function sanitizeRemoteSettings(
  remote: Record<string, unknown>,
  current: Settings,
): Partial<Settings> {
  const out: Record<string, unknown> = {};
  for (const key of SYNCED_SETTINGS) {
    const value = remote[key];
    if (value === undefined || typeof value !== typeof current[key]) continue;
    out[key] = value;
  }
  if (out.theme !== undefined && !['light', 'dark', 'system'].includes(out.theme as string))
    delete out.theme;
  if (out.locale !== undefined && !['pt-BR', 'en'].includes(out.locale as string))
    delete out.locale;
  if (out.spellLang !== undefined && !['off', 'pt-BR', 'en-US'].includes(out.spellLang as string))
    delete out.spellLang;
  if (out.viewMode !== undefined && !['code', 'split', 'pdf'].includes(out.viewMode as string))
    delete out.viewMode;
  if (out.fontSize !== undefined) {
    const size = out.fontSize as number;
    if (!Number.isFinite(size) || size < 8 || size > 40) delete out.fontSize;
  }
  for (const k of ['gitName', 'gitEmail'] as const)
    if (typeof out[k] === 'string')
      // Sem quebras de linha/controles: vão para o autor do commit.
      out[k] = (out[k] as string).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 200);
  return out as Partial<Settings>;
}

const readChangedAt = (): number => {
  try {
    return Number(globalThis.localStorage?.getItem(CHANGED_KEY)) || 0;
  } catch {
    return 0;
  }
};
const writeChangedAt = (at: number): void => {
  try {
    globalThis.localStorage?.setItem(CHANGED_KEY, String(at));
  } catch {
    // Sem armazenamento: na próxima sincronização o servidor vence.
  }
};

export function createAppAccountActions(
  platform: Platform,
  vault: Vault,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): AppAccountActions {
  const fetchFn = platform.httpFetch ?? ((url, init) => globalThis.fetch(url, init));
  const patch = (p: Partial<AppAccountState>) => set({ app: { ...get().app, ...p } });
  let pushTimer: ReturnType<typeof setTimeout> | undefined;

  const accountConfig = () => {
    const { accountUrl, accountKey } = get().settings;
    const url = accountUrl.trim() || platform.config?.supabaseUrl?.trim();
    const anonKey = accountKey.trim() || platform.config?.supabaseAnonKey?.trim();
    return url && anonKey ? { url, anonKey } : null;
  };

  const client = (): AppAccountClient => {
    const config = accountConfig();
    if (!config) throw new Error('Informe o endereço e a chave pública do servidor de contas.');
    return new AppAccountClient(config, fetchFn);
  };

  const guarded = async (busy: AppAccountState['busy'], task: () => Promise<void>) => {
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

  /** A sessão só vale para o servidor em que foi criada: trocar a URL não leva o token junto. */
  const stored = () => {
    const saved = vault.get<AppSession & { server?: string }>(VAULT_KEY);
    return saved && saved.server === accountConfig()?.url ? saved : undefined;
  };
  const withServer = (next: AppSession): AppSession =>
    ({ ...next, server: accountConfig()?.url }) as AppSession;

  /** Sessão válida (renovada se preciso); a renovada volta para o cofre. */
  const session = async (): Promise<AppSession> => {
    const saved = stored();
    if (!saved) throw new Error('Entre na sua conta CapivaTeX.');
    return client().validSession(saved, (next) => {
      vault.set(VAULT_KEY, withServer(next)).catch((e) => fail(e));
    });
  };

  const persistSession = async (next: AppSession) => {
    if (!vault.unlocked) throw new Error(LOCKED);
    await vault.set(VAULT_KEY, withServer(next));
    patch({ user: next.user, needsConfirmation: false });
  };

  const push = async (current: AppSession): Promise<void> => {
    const at = await client().putSettings(current, pickSynced(get().settings));
    writeChangedAt(at);
    patch({ lastSyncAt: at });
  };

  /** A edição mais recente vence: o que o usuário mudou aqui não é desfeito pelo servidor. */
  const reconcile = async (): Promise<void> => {
    clearTimeout(pushTimer);
    const current = await session();
    const remote = await client().getSettings(current);
    if (!remote || readChangedAt() > remote.updatedAt) return push(current);
    // O que vem do servidor é dado externo: só chaves conhecidas, nos tipos esperados.
    get().updateSettings(sanitizeRemoteSettings(remote.settings, get().settings), true);
    writeChangedAt(remote.updatedAt);
    patch({ lastSyncAt: remote.updatedAt });
  };

  return {
    appConfigured: () => accountConfig() !== null,

    loadApp() {
      clearTimeout(pushTimer);
      const saved = stored();
      patch({
        configured: accountConfig() !== null,
        user: saved?.user ?? null,
        needsConfirmation: false,
      });
    },

    async appSignUp(email, password, name) {
      return guarded('auth', async () => {
        const result = await client().signUp(email, password, name);
        if (result.session) {
          await persistSession(result.session);
          await reconcile();
        } else patch({ needsConfirmation: true });
      });
    },

    async appSignIn(email, password) {
      return guarded('auth', async () => {
        if (!vault.unlocked) throw new Error(LOCKED);
        await persistSession(await client().signIn(email, password));
        await reconcile();
      });
    },

    async appSignInSocial(provider) {
      return guarded('auth', async () => {
        const oauth = platform.oauth;
        if (!vault.unlocked) throw new Error(LOCKED);
        if (!oauth) throw new Error('Login social indisponível nesta plataforma.');
        const c = client();
        const { url, verifier } = await c.socialUrl(provider, await oauth.prepare());
        const code = AppAccountClient.parseSocialRedirect(await oauth.authorize(url));
        await persistSession(await c.exchangeSocial(code, verifier));
        await reconcile();
      });
    },

    async appRecover(email) {
      return guarded('auth', async () => {
        const origin = (globalThis as { location?: Location }).location?.origin;
        await client().recover(email, origin && /^https?:/.test(origin) ? `${origin}/` : undefined);
        set({ lastNotice: 'Enviamos as instruções de recuperação, se o e-mail existir.' });
      });
    },

    async appSignOut() {
      clearTimeout(pushTimer);
      const saved = stored();
      // Falha de rede ao sair não pode impedir o logout local.
      if (saved)
        await client()
          .signOut(saved)
          .catch(() => undefined);
      await vault.remove(VAULT_KEY).catch(() => undefined);
      patch({ user: null, lastSyncAt: null, needsConfirmation: false });
    },

    async appUpdateProfile(changes) {
      return guarded('auth', async () => {
        const user = await client().updateProfile(await session(), changes);
        const saved = stored();
        if (saved) await vault.set(VAULT_KEY, withServer({ ...saved, user }));
        patch({ user });
        set({ lastNotice: '✓ Conta atualizada' });
      });
    },

    async appSyncNow() {
      await guarded('sync', async () => {
        await reconcile();
        set({ lastNotice: '✓ Configurações sincronizadas' });
      });
    },

    appScheduleSync() {
      // Anota a edição mesmo sem login: ao entrar, a mais recente decide quem vence.
      writeChangedAt(Date.now());
      if (!stored()) return;
      clearTimeout(pushTimer);
      pushTimer = setTimeout(
        () =>
          void session()
            .then(push)
            .catch(() => undefined),
        PUSH_DEBOUNCE_MS,
      );
    },
  };
}
