import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { AppAccountClient, normalizeAccountUrl } from './appAccount';
import { startFakeAccounts } from './testAccountServer';

describe('normalizeAccountUrl', () => {
  test('accepts https and local http only, strips the trailing slash', () => {
    expect(normalizeAccountUrl('https://abc.supabase.co/')).toBe('https://abc.supabase.co');
    expect(normalizeAccountUrl('http://127.0.0.1:54321')).toBe('http://127.0.0.1:54321');
  });
  test('rejects plain http, credentials, query strings and garbage', () => {
    for (const bad of [
      'http://abc.supabase.co',
      'https://u:p@abc.supabase.co',
      'https://abc.supabase.co/?x=1',
      'not a url',
    ])
      expect(() => normalizeAccountUrl(bad), bad).toThrow();
  });
});

describe('AppAccountClient (Supabase falso)', () => {
  let fake: Awaited<ReturnType<typeof startFakeAccounts>>;
  let client: AppAccountClient;
  beforeAll(async () => {
    fake = await startFakeAccounts();
    client = new AppAccountClient({ url: fake.url, anonKey: fake.anonKey }, (u, i) => fetch(u, i));
  });
  afterAll(() => fake.close());

  test('rejects a missing anon key and a wrong one', async () => {
    expect(() => new AppAccountClient({ url: fake.url, anonKey: ' ' }, fetch)).toThrow();
    const wrong = new AppAccountClient({ url: fake.url, anonKey: 'WRONG' }, (u, i) => fetch(u, i));
    await expect(wrong.signIn('a@b.co', 'x')).rejects.toThrow(/negado/);
  });

  test('sign up, sign in, wrong password, duplicate and weak password', async () => {
    const created = await client.signUp('ana@example.com', 'senha-forte-1', 'Ana');
    expect(created.needsConfirmation).toBe(false);
    expect(created.session?.user).toMatchObject({ email: 'ana@example.com', name: 'Ana' });
    await expect(client.signUp('ana@example.com', 'senha-forte-1')).rejects.toThrow(
      /Não foi possível criar/,
    );
    await expect(client.signUp('b@example.com', 'curta')).rejects.toThrow(/fraca/);
    const session = await client.signIn('ana@example.com', 'senha-forte-1');
    expect(session.user.provider).toBe('email');
    await expect(client.signIn('ana@example.com', 'errada-errada')).rejects.toThrow(/incorretos/);
  });

  test('error messages never echo the e-mail or password', async () => {
    const err = await client.signIn('ana@example.com', 'SEGREDO-XYZ').catch((e: Error) => e);
    expect((err as Error).message).not.toContain('SEGREDO-XYZ');
    expect((err as Error).message).not.toContain('ana@example.com');
  });

  test('refresh rotates tokens; validSession only refreshes near expiry', async () => {
    const session = await client.signIn('ana@example.com', 'senha-forte-1');
    let refreshed = 0;
    const same = await client.validSession(session, () => void refreshed++);
    expect(same).toBe(session);
    expect(refreshed).toBe(0);
    const next = await client.validSession(
      { ...session, expiresAt: Date.now() + 1000 },
      () => void refreshed++,
    );
    expect(refreshed).toBe(1);
    expect(next.accessToken).not.toBe(session.accessToken);
    // O refresh token antigo foi consumido.
    await expect(client.refresh(session)).rejects.toThrow(/expirada/);
  });

  test('updates the name and the password, and sign out invalidates the token', async () => {
    const session = await client.signIn('ana@example.com', 'senha-forte-1');
    expect((await client.updateProfile(session, { name: 'Ana Maria' })).name).toBe('Ana Maria');
    await expect(client.updateProfile(session, { password: 'senha-forte-1' })).rejects.toThrow(
      /diferente/,
    );
    await client.updateProfile(session, { password: 'senha-nova-22' });
    await expect(client.signIn('ana@example.com', 'senha-forte-1')).rejects.toThrow();
    await client.signIn('ana@example.com', 'senha-nova-22');
    await client.signOut(session);
    await expect(client.updateProfile(session, { name: 'x' })).rejects.toThrow();
  });

  test('password recovery request succeeds without revealing whether the account exists', async () => {
    await expect(
      client.recover('ninguem@example.com', 'http://127.0.0.1/'),
    ).resolves.toBeUndefined();
  });

  test('social login uses PKCE: the code only works with the matching verifier', async () => {
    const { url, verifier } = await client.socialUrl('google', 'http://127.0.0.1:1/');
    expect(new URL(url).searchParams.get('code_challenge_method')).toBe('s256');
    expect(new URL(url).searchParams.get('provider')).toBe('google');
    const code = fake.socialLogin('gabi@example.com', url);
    await expect(client.exchangeSocial(code, 'outro-verifier')).rejects.toThrow();
    const again = fake.socialLogin('gabi@example.com', url);
    const session = await client.exchangeSocial(again, verifier);
    expect(session.user.email).toBe('gabi@example.com');
    expect(AppAccountClient.parseSocialRedirect(`?code=${again}`)).toBe(again);
    expect(() => AppAccountClient.parseSocialRedirect('?error=access_denied')).toThrow(/recusado/);
    expect(() => AppAccountClient.parseSocialRedirect('?foo=1')).toThrow(/sem código/);
  });

  test('reads the recovery link fragment and resolves the user behind its token', async () => {
    const session = await client.signIn('ana@example.com', 'senha-nova-22');
    const parsed = AppAccountClient.parseTokenFragment(
      `#access_token=${session.accessToken}&refresh_token=${session.refreshToken}&expires_in=3600&type=recovery`,
    );
    expect(parsed.type).toBe('recovery');
    const rebuilt = await client.sessionFromTokens(
      parsed.accessToken,
      parsed.refreshToken,
      parsed.expiresIn,
    );
    expect(rebuilt.user.email).toBe('ana@example.com');
    expect(() => AppAccountClient.parseTokenFragment('#error_code=otp_expired')).toThrow(/expirou/);
    expect(() => AppAccountClient.parseTokenFragment('')).toThrow(/inválido/);
  });

  test('settings: empty at first, then saved per user and isolated between users', async () => {
    const ana = await client.signIn('ana@example.com', 'senha-nova-22');
    expect(await client.getSettings(ana)).toBeNull();
    await client.putSettings(ana, { theme: 'dark', fontSize: 16 });
    expect((await client.getSettings(ana))?.settings).toEqual({ theme: 'dark', fontSize: 16 });
    const { url, verifier } = await client.socialUrl('github', 'http://127.0.0.1:1/');
    const gabi = await client.exchangeSocial(fake.socialLogin('gabi@example.com', url), verifier);
    expect(await client.getSettings(gabi)).toBeNull();
    // Enviar com o id de outro usuário é recusado (RLS).
    await expect(
      client.putSettings({ ...gabi, user: { ...gabi.user, id: ana.user.id } }, { theme: 'light' }),
    ).rejects.toThrow();
  });
});

describe('with e-mail confirmation required', () => {
  test('sign up returns no session and sign in is blocked until confirmed', async () => {
    const fake = await startFakeAccounts({ confirmEmail: true });
    const client = new AppAccountClient({ url: fake.url, anonKey: fake.anonKey }, (u, i) =>
      fetch(u, i),
    );
    const result = await client.signUp('novo@example.com', 'senha-forte-1');
    expect(result).toEqual({ session: null, needsConfirmation: true });
    await expect(client.signIn('novo@example.com', 'senha-forte-1')).rejects.toThrow(/Confirme/);
    await fake.close();
  });
});
