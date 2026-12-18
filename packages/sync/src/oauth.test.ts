import { describe, expect, test, vi } from 'vitest';
import {
  buildAuthRequest,
  exchangeCode,
  parseRedirect,
  pkceChallenge,
  validAccessToken,
  type OAuthClient,
} from './oauth';

const client: OAuthClient = { clientId: 'cid', tokenUrl: 'https://t.example/token' };

const reply = (body: unknown, status = 200) =>
  vi.fn(
    async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }),
  );

describe('PKCE', () => {
  test('S256 challenge matches the RFC 7636 test vector', async () => {
    expect(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  test('auth URL carries challenge, state, scope and offline access', async () => {
    const req = await buildAuthRequest(client, 'http://127.0.0.1:5/cb', 'scopeX');
    const u = new URL(req.url);
    expect(u.searchParams.get('code_challenge')).toBe(await pkceChallenge(req.verifier));
    expect(u.searchParams.get('code_challenge_method')).toBe('S256');
    expect(u.searchParams.get('state')).toBe(req.state);
    expect(u.searchParams.get('scope')).toBe('scopeX');
    expect(u.searchParams.get('access_type')).toBe('offline');
  });
});

describe('redirect parsing', () => {
  test('returns the code, rejects wrong state, provider errors and missing code', () => {
    expect(parseRedirect('?code=abc&state=s1', 's1')).toBe('abc');
    expect(() => parseRedirect('?code=abc&state=outro', 's1')).toThrow(/state/);
    expect(() => parseRedirect('?error=access_denied&state=s1', 's1')).toThrow(/recusada/);
    expect(() => parseRedirect('?state=s1', 's1')).toThrow(/sem código/);
  });
});

describe('token endpoint', () => {
  test('exchanges a code, sending the verifier (and secret when configured)', async () => {
    const fetchFn = reply({ access_token: 'A', refresh_token: 'R', expires_in: 3600 });
    const tokens = await exchangeCode(
      fetchFn,
      { ...client, clientSecret: 'S' },
      'cod',
      'ver',
      'http://r',
    );
    expect(tokens.accessToken).toBe('A');
    expect(tokens.refreshToken).toBe('R');
    const body = new URLSearchParams(fetchFn.mock.calls[0]![1]!.body as string);
    expect(Object.fromEntries(body)).toMatchObject({
      grant_type: 'authorization_code',
      code: 'cod',
      code_verifier: 'ver',
      client_secret: 'S',
    });
  });

  test('reports provider errors', async () => {
    await expect(
      exchangeCode(reply({ error: 'invalid_grant' }, 400), client, 'c', 'v', 'r'),
    ).rejects.toThrow(/invalid_grant/);
  });

  test('reuses a fresh token; refreshes an expiring one and keeps the refresh token', async () => {
    const fetchFn = reply({ access_token: 'NOVO', expires_in: 3600 });
    const onRefreshed = vi.fn();
    const fresh = { accessToken: 'VELHO', refreshToken: 'R', expiresAt: Date.now() + 3_600_000 };
    expect(await validAccessToken(fetchFn, client, fresh, onRefreshed)).toBe('VELHO');
    expect(fetchFn).not.toHaveBeenCalled();
    const stale = { ...fresh, expiresAt: Date.now() + 1000 };
    expect(await validAccessToken(fetchFn, client, stale, onRefreshed)).toBe('NOVO');
    expect(onRefreshed.mock.calls[0]![0]).toMatchObject({ accessToken: 'NOVO', refreshToken: 'R' });
  });
});
