import type { FetchFn } from './gitHttp';

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

export interface OAuthClient {
  clientId: string;
  /** Clientes "Web"/"Desktop" do Google exigem um segredo no token endpoint (não é confidencial em apps públicos). */
  clientSecret?: string;
  tokenUrl?: string;
  authUrl?: string;
}

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  /** Instante (ms desde 1970) em que o access token expira. */
  expiresAt: number;
}

const b64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

export function randomString(byteLength = 32): string {
  return b64url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

/** PKCE (RFC 7636), método S256. */
export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(digest));
}

export interface AuthRequest {
  url: string;
  verifier: string;
  state: string;
}

export async function buildAuthRequest(
  client: OAuthClient,
  redirectUri: string,
  scope: string,
): Promise<AuthRequest> {
  const verifier = randomString(48);
  const state = randomString(16);
  const params = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope,
    state,
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent',
  });
  return { url: `${client.authUrl ?? GOOGLE_AUTH_URL}?${params}`, verifier, state };
}

/** Lê `code` e `state` do redirecionamento; recusa estado diferente (CSRF) e erros do provedor. */
export function parseRedirect(query: string, expectedState: string): string {
  const params = new URLSearchParams(query.replace(/^[?#]/, ''));
  const error = params.get('error');
  if (error) throw new Error(`Autorização recusada (${error}).`);
  if (params.get('state') !== expectedState)
    throw new Error('Resposta de autorização inválida (state).');
  const code = params.get('code');
  if (!code) throw new Error('Resposta de autorização sem código.');
  return code;
}

async function tokenRequest(
  fetchFn: FetchFn,
  client: OAuthClient,
  form: Record<string, string>,
  previousRefresh?: string,
): Promise<TokenSet> {
  const body = new URLSearchParams({
    client_id: client.clientId,
    ...(client.clientSecret ? { client_secret: client.clientSecret } : {}),
    ...form,
  });
  const res = await fetchFn(client.tokenUrl ?? GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: body.toString(),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      `Falha na autenticação (${json.error ?? res.status}): ${json.error_description ?? ''}`.trim(),
    );
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? previousRefresh,
    expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000,
  };
}

export function exchangeCode(
  fetchFn: FetchFn,
  client: OAuthClient,
  code: string,
  verifier: string,
  redirectUri: string,
): Promise<TokenSet> {
  return tokenRequest(fetchFn, client, {
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri,
  });
}

export function refreshTokens(
  fetchFn: FetchFn,
  client: OAuthClient,
  tokens: TokenSet,
): Promise<TokenSet> {
  if (!tokens.refreshToken) throw new Error('Sessão expirada: conecte ao Google Drive de novo.');
  return tokenRequest(
    fetchFn,
    client,
    { grant_type: 'refresh_token', refresh_token: tokens.refreshToken },
    tokens.refreshToken,
  );
}

/** Access token válido por pelo menos 60 s; renova (e avisa quem persiste) quando preciso. */
export async function validAccessToken(
  fetchFn: FetchFn,
  client: OAuthClient,
  tokens: TokenSet,
  onRefreshed: (next: TokenSet) => void,
): Promise<string> {
  if (tokens.expiresAt - Date.now() > 60_000) return tokens.accessToken;
  const next = await refreshTokens(fetchFn, client, tokens);
  onRefreshed(next);
  return next.accessToken;
}
