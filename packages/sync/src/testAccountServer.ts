import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';

interface User {
  id: string;
  email: string;
  password: string;
  name?: string;
  confirmed: boolean;
  provider: string;
}

export interface FakeAccountOptions {
  /** Projeto exige confirmar o e-mail (cadastro não devolve sessão). */
  confirmEmail?: boolean;
  anonKey?: string;
}

/** Só para testes: imita o trecho do Supabase (GoTrue + PostgREST) que o CapivaTeX usa. */
export async function startFakeAccounts(options: FakeAccountOptions = {}) {
  const anonKey = options.anonKey ?? 'ANON';
  const users = new Map<string, User>();
  const accessTokens = new Map<string, string>();
  const refreshTokens = new Map<string, string>();
  const socialCodes = new Map<string, { email: string; challenge: string }>();
  const settings = new Map<string, { settings: unknown; updated_at: string }>();
  const requests: { method: string; path: string; body: unknown }[] = [];
  let ttl = 3600;

  const body = async (req: IncomingMessage): Promise<unknown> => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const text = Buffer.concat(chunks).toString();
    return text ? JSON.parse(text) : {};
  };
  const publicUser = (u: User) => ({
    id: u.id,
    email: u.email,
    email_confirmed_at: u.confirmed ? '2026-01-01T00:00:00Z' : null,
    user_metadata: u.name ? { name: u.name } : {},
    app_metadata: { provider: u.provider },
  });
  const issue = (u: User) => {
    const access = `acc-${randomUUID()}`;
    const refresh = `ref-${randomUUID()}`;
    accessTokens.set(access, u.id);
    refreshTokens.set(refresh, u.id);
    return { access_token: access, refresh_token: refresh, expires_in: ttl, user: publicUser(u) };
  };
  const byId = (id: string) => [...users.values()].find((u) => u.id === id);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    // CORS: o site estático (outra origem) chama esta API direto do navegador.
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'apikey, authorization, content-type, prefer',
      'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
    };
    const json = (status: number, value: unknown) =>
      res
        .writeHead(status, { 'content-type': 'application/json', ...cors })
        .end(status === 204 ? undefined : JSON.stringify(value));
    if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
    const data = req.method === 'GET' ? {} : await body(req);
    requests.push({ method: req.method ?? '', path: url.pathname + url.search, body: data });
    if (req.headers.apikey !== anonKey) return json(401, { message: 'No API key found' });
    const bearer = String(req.headers.authorization ?? '').replace(/^Bearer /, '');
    const authed = byId(accessTokens.get(bearer) ?? '');
    const d = data as Record<string, any>;

    if (url.pathname === '/auth/v1/signup') {
      if ([...users.values()].some((u) => u.email === d.email))
        return json(422, { error_code: 'user_already_exists', msg: 'exists' });
      if (String(d.password).length < 8)
        return json(422, { error_code: 'weak_password', msg: 'weak' });
      const user: User = {
        id: randomUUID(),
        email: d.email,
        password: d.password,
        name: d.data?.name,
        confirmed: !options.confirmEmail,
        provider: 'email',
      };
      users.set(user.id, user);
      return json(200, options.confirmEmail ? publicUser(user) : issue(user));
    }
    if (url.pathname === '/auth/v1/token') {
      const grant = url.searchParams.get('grant_type');
      if (grant === 'password') {
        const user = [...users.values()].find((u) => u.email === d.email);
        if (!user || user.password !== d.password)
          return json(400, { error_code: 'invalid_credentials', msg: 'bad' });
        if (!user.confirmed) return json(400, { error_code: 'email_not_confirmed', msg: 'nc' });
        return json(200, issue(user));
      }
      if (grant === 'refresh_token') {
        const user = byId(refreshTokens.get(d.refresh_token) ?? '');
        if (!user) return json(400, { error_code: 'refresh_token_not_found', msg: 'x' });
        refreshTokens.delete(d.refresh_token);
        return json(200, issue(user));
      }
      if (grant === 'pkce') {
        const entry = socialCodes.get(d.auth_code);
        const challenge = createHash('sha256').update(String(d.code_verifier)).digest('base64url');
        if (!entry || entry.challenge !== challenge)
          return json(400, { error_code: 'validation_failed', msg: 'pkce' });
        socialCodes.delete(d.auth_code);
        const user = [...users.values()].find((u) => u.email === entry.email)!;
        return json(200, issue(user));
      }
    }
    if (url.pathname === '/auth/v1/recover') return json(200, {});
    if (url.pathname === '/auth/v1/logout') {
      accessTokens.delete(bearer);
      return json(204, {});
    }
    if (url.pathname === '/auth/v1/user') {
      if (!authed) return json(401, { error_code: 'session_expired', msg: 'no' });
      if (d.password !== undefined) {
        if (d.password === authed.password)
          return json(422, { error_code: 'same_password', msg: 'same' });
        authed.password = d.password;
      }
      if (d.data?.name !== undefined) authed.name = d.data.name;
      return json(200, publicUser(authed));
    }
    if (url.pathname === '/rest/v1/user_settings') {
      if (!authed) return json(401, { message: 'JWT' });
      if (req.method === 'GET') {
        const row = settings.get(authed.id);
        return json(200, row ? [row] : []);
      }
      // RLS: só a própria linha.
      if (d.user_id !== authed.id) return json(403, { message: 'RLS' });
      settings.set(authed.id, { settings: d.settings, updated_at: d.updated_at });
      return json(201, {});
    }
    return json(404, { message: 'not found' });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;

  return {
    url: `http://127.0.0.1:${port}`,
    anonKey,
    requests,
    /** Simula o retorno do provedor social: devolve o código que o app trocará (PKCE). */
    socialLogin(email: string, authorizeUrl: string): string {
      const challenge = new URL(authorizeUrl).searchParams.get('code_challenge')!;
      let user = [...users.values()].find((u) => u.email === email);
      if (!user) {
        user = {
          id: randomUUID(),
          email,
          password: randomUUID(),
          confirmed: true,
          provider: 'google',
        };
        users.set(user.id, user);
      }
      const code = `code-${randomUUID()}`;
      socialCodes.set(code, { email, challenge });
      return code;
    },
    expireAccessTokens: () => accessTokens.clear(),
    setTtl: (seconds: number) => void (ttl = seconds),
    userCount: () => users.size,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
