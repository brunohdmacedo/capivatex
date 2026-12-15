import type { FetchFn } from './gitHttp';
import { pkceChallenge, randomString } from './oauth';

/**
 * Conta do CapivaTeX (cadastro, login, perfil) sobre o Supabase Auth (GoTrue) e PostgREST.
 * Fala direto com a API REST: a chave `anon` é pública por projeto; quem protege os dados são as
 * regras de linha (RLS) de `supabase/schema.sql`.
 */

export interface AppAccountConfig {
  /** URL do projeto, ex.: https://abcd1234.supabase.co */
  url: string;
  /** Chave pública (anon) do projeto. */
  anonKey: string;
}

export interface AppUser {
  id: string;
  email: string;
  name?: string;
  /** email, google, github, azure... */
  provider?: string;
  emailConfirmed: boolean;
}

export interface AppSession {
  accessToken: string;
  refreshToken: string;
  /** Instante (ms) em que o access token expira. */
  expiresAt: number;
  user: AppUser;
}

/** `azure` é o provedor "Microsoft" do Supabase. */
export type SocialProvider = 'google' | 'github' | 'azure';

export interface SignUpResult {
  session: AppSession | null;
  /** O projeto exige confirmar o e-mail antes do primeiro login. */
  needsConfirmation: boolean;
}

export interface SettingsRecord {
  settings: Record<string, unknown>;
  updatedAt: number;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Valida e normaliza a URL do projeto: HTTPS (ou localhost em desenvolvimento), sem segredos. */
export function normalizeAccountUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error('Endereço do servidor de contas inválido.');
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error('O servidor de contas precisa usar HTTPS.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('O endereço do servidor de contas não pode ter usuário, parâmetros ou âncora.');
  }
  return url.origin + url.pathname.replace(/\/+$/, '');
}

interface RawUser {
  id?: string;
  email?: string;
  email_confirmed_at?: string | null;
  user_metadata?: { name?: string; full_name?: string };
  app_metadata?: { provider?: string };
}

interface RawSession extends RawUser {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: RawUser;
}

interface RawError {
  error?: string;
  error_code?: string;
  error_description?: string;
  msg?: string;
  message?: string;
}

const ERROR_TEXT: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed: 'Confirme seu e-mail antes de entrar (veja a caixa de entrada).',
  // Mesma resposta para e-mail novo ou existente: não revela quem tem cadastro.
  user_already_exists:
    'Não foi possível criar a conta. Se já tem cadastro, entre ou recupere a senha.',
  email_exists: 'Não foi possível criar a conta. Se já tem cadastro, entre ou recupere a senha.',
  weak_password: 'Senha fraca: use pelo menos 8 caracteres, misturando letras e números.',
  over_request_rate_limit: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
  over_email_send_rate_limit: 'Muitos e-mails enviados. Aguarde um pouco e tente de novo.',
  signup_disabled: 'O cadastro está desativado neste servidor.',
  validation_failed: 'E-mail ou senha em formato inválido.',
  same_password: 'A nova senha precisa ser diferente da atual.',
  session_expired: 'Sessão expirada: entre de novo.',
  refresh_token_not_found: 'Sessão expirada: entre de novo.',
};

function toUser(raw: RawUser): AppUser {
  return {
    id: raw.id ?? '',
    email: raw.email ?? '',
    name: raw.user_metadata?.name ?? raw.user_metadata?.full_name,
    provider: raw.app_metadata?.provider,
    emailConfirmed: !!raw.email_confirmed_at,
  };
}

function toSession(raw: RawSession, now: number): AppSession | null {
  if (!raw.access_token || !raw.refresh_token) return null;
  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token,
    expiresAt: now + (raw.expires_in ?? 3600) * 1000,
    user: toUser(raw.user ?? raw),
  };
}

export class AppAccountClient {
  private readonly base: string;
  private readonly anonKey: string;
  private readonly fetchFn: FetchFn;

  constructor(config: AppAccountConfig, fetchFn: FetchFn) {
    this.base = normalizeAccountUrl(config.url);
    this.anonKey = config.anonKey.trim();
    if (!this.anonKey) throw new Error('Informe a chave pública (anon) do servidor de contas.');
    this.fetchFn = fetchFn;
  }

  private async call<T>(
    path: string,
    init: {
      method?: string;
      body?: unknown;
      token?: string;
      headers?: Record<string, string>;
    } = {},
  ): Promise<T> {
    const res = await this.fetchFn(`${this.base}${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers: {
        apikey: this.anonKey,
        Authorization: `Bearer ${init.token ?? this.anonKey}`,
        ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...init.headers,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await res.text();
    let json: unknown = {};
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = {};
      }
    }
    if (!res.ok) throw new Error(this.explain(res.status, json as RawError));
    return json as T;
  }

  /** Mensagem em português; nunca inclui e-mail, senha ou tokens. */
  private explain(status: number, error: RawError): string {
    const code = error.error_code ?? error.error;
    if (code && ERROR_TEXT[code]) return ERROR_TEXT[code]!;
    if (status === 429) return ERROR_TEXT.over_request_rate_limit!;
    if (status === 401 || status === 403) return 'Acesso negado pelo servidor de contas.';
    const detail = error.msg ?? error.message ?? error.error_description;
    void detail; // texto do servidor não é repetido ao usuário
    return `Falha no servidor de contas (${status}).`;
  }

  async signUp(email: string, password: string, name?: string): Promise<SignUpResult> {
    const raw = await this.call<RawSession>('/auth/v1/signup', {
      body: { email: email.trim(), password, data: name?.trim() ? { name: name.trim() } : {} },
    });
    const session = toSession(raw, Date.now());
    return { session, needsConfirmation: session === null };
  }

  async signIn(email: string, password: string): Promise<AppSession> {
    const raw = await this.call<RawSession>('/auth/v1/token?grant_type=password', {
      body: { email: email.trim(), password },
    });
    const session = toSession(raw, Date.now());
    if (!session) throw new Error('Resposta de login inválida.');
    return session;
  }

  async refresh(session: AppSession): Promise<AppSession> {
    const raw = await this.call<RawSession>('/auth/v1/token?grant_type=refresh_token', {
      body: { refresh_token: session.refreshToken },
    });
    const next = toSession(raw, Date.now());
    if (!next) throw new Error(ERROR_TEXT.session_expired);
    return next;
  }

  /** Access token válido por pelo menos 60 s; renova (e avisa quem persiste) quando preciso. */
  async validSession(
    session: AppSession,
    onRefreshed: (next: AppSession) => void,
  ): Promise<AppSession> {
    if (session.expiresAt - Date.now() > 60_000) return session;
    // Renovações simultâneas dividem uma só chamada: o refresh token é de uso único.
    const pending = this.refreshing.get(session.refreshToken);
    if (pending) return pending;
    const task = this.refresh(session).then((next) => {
      onRefreshed(next);
      return next;
    });
    this.refreshing.set(session.refreshToken, task);
    return task.finally(() => this.refreshing.delete(session.refreshToken));
  }
  private readonly refreshing = new Map<string, Promise<AppSession>>();

  async recover(email: string, redirectTo?: string): Promise<void> {
    if (redirectTo && !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(redirectTo))
      throw new Error('Endereço de retorno inválido.');
    const query = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : '';
    await this.call(`/auth/v1/recover${query}`, { body: { email: email.trim() } });
  }

  async updateProfile(
    session: AppSession,
    changes: { name?: string; password?: string },
  ): Promise<AppUser> {
    const body: Record<string, unknown> = {};
    if (changes.name !== undefined) body.data = { name: changes.name.trim() };
    if (changes.password !== undefined) body.password = changes.password;
    return toUser(
      await this.call<RawUser>('/auth/v1/user', {
        method: 'PUT',
        body,
        token: session.accessToken,
      }),
    );
  }

  async signOut(session: AppSession): Promise<void> {
    // Falha de rede ao sair não impede o logout local; o chamador ignora o erro.
    await this.call('/auth/v1/logout', { method: 'POST', body: {}, token: session.accessToken });
  }

  /** Endereço de login social (PKCE). O `verifier` fica com quem chama até a troca do código. */
  async socialUrl(
    provider: SocialProvider,
    redirectTo: string,
  ): Promise<{ url: string; verifier: string }> {
    const verifier = randomString(48);
    const params = new URLSearchParams({
      provider,
      redirect_to: redirectTo,
      code_challenge: await pkceChallenge(verifier),
      code_challenge_method: 's256',
    });
    return { url: `${this.base}/auth/v1/authorize?${params}`, verifier };
  }

  /** Lê o `code` do redirecionamento do login social; recusa erros do provedor. */
  static parseSocialRedirect(query: string): string {
    const params = new URLSearchParams(query.replace(/^[?#]/, ''));
    const error = params.get('error_code') ?? params.get('error');
    if (error) throw new Error(`Login recusado (${error}).`);
    const code = params.get('code');
    if (!code) throw new Error('Resposta de login sem código.');
    return code;
  }

  async exchangeSocial(code: string, verifier: string): Promise<AppSession> {
    const raw = await this.call<RawSession>('/auth/v1/token?grant_type=pkce', {
      body: { auth_code: code, code_verifier: verifier },
    });
    const session = toSession(raw, Date.now());
    if (!session) throw new Error('Resposta de login inválida.');
    return session;
  }

  /** Dados do usuário dono de um access token (usado ao voltar do link de recuperação). */
  async userFor(accessToken: string): Promise<AppUser> {
    return toUser(await this.call<RawUser>('/auth/v1/user', { token: accessToken }));
  }

  /** Lê os tokens que o link de recuperação/confirmação coloca no fragmento (`#access_token=…`). */
  static parseTokenFragment(hash: string): {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    type: string | null;
  } {
    const params = new URLSearchParams(hash.replace(/^#/, ''));
    const error = params.get('error_code') ?? params.get('error');
    if (error) {
      throw new Error(
        error === 'otp_expired' ? 'O link expirou. Peça um novo.' : `Link inválido (${error}).`,
      );
    }
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    if (!accessToken || !refreshToken) throw new Error('Link inválido ou já utilizado.');
    return {
      accessToken,
      refreshToken,
      expiresIn: Number(params.get('expires_in')) || 3600,
      type: params.get('type'),
    };
  }

  async sessionFromTokens(
    accessToken: string,
    refreshToken: string,
    expiresIn: number,
  ): Promise<AppSession> {
    return {
      accessToken,
      refreshToken,
      expiresAt: Date.now() + expiresIn * 1000,
      user: await this.userFor(accessToken),
    };
  }

  /** Preferências guardadas da conta (uma linha por usuário, protegida por RLS). */
  async getSettings(session: AppSession): Promise<SettingsRecord | null> {
    const rows = await this.call<{ settings: Record<string, unknown>; updated_at: string }[]>(
      '/rest/v1/user_settings?select=settings,updated_at&limit=1',
      { token: session.accessToken },
    );
    const row = rows[0];
    if (!row) return null;
    const updatedAt = Date.parse(row.updated_at);
    const plain =
      typeof row.settings === 'object' && row.settings !== null && !Array.isArray(row.settings);
    if (!plain || !Number.isFinite(updatedAt))
      throw new Error('Resposta inválida do servidor de contas.');
    return { settings: row.settings, updatedAt };
  }

  async putSettings(session: AppSession, settings: Record<string, unknown>): Promise<number> {
    const updatedAt = Date.now();
    await this.call('/rest/v1/user_settings?on_conflict=user_id', {
      body: {
        user_id: session.user.id,
        settings,
        updated_at: new Date(updatedAt).toISOString(),
      },
      token: session.accessToken,
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    });
    return updatedAt;
  }
}
