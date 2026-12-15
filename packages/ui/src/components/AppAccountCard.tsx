import { Loader2, UserRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { SocialProvider } from 'capivatex-sync';
import { useApp, useT } from '../context';
import { Button } from './ui/button';

const INPUT =
  'h-9 w-full min-w-0 rounded-md border border-border bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-primary/40';

const SOCIAL: { id: SocialProvider; label: string }[] = [
  { id: 'google', label: 'Google' },
  { id: 'azure', label: 'Microsoft' },
  { id: 'github', label: 'GitHub' },
];

function ServerSettings() {
  const t = useT();
  const url = useApp((s) => s.settings.accountUrl);
  const key = useApp((s) => s.settings.accountKey);
  const update = useApp((s) => s.updateSettings);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{t('accountServerHelp')}</p>
      <input
        className={INPUT}
        placeholder={t('accountServerUrl')}
        value={url}
        onChange={(e) => update({ accountUrl: e.target.value })}
        data-testid="app-server-url"
      />
      <input
        className={INPUT}
        placeholder={t('accountServerKey')}
        value={key}
        onChange={(e) => update({ accountKey: e.target.value })}
        data-testid="app-server-key"
      />
    </div>
  );
}

function SignedIn() {
  const t = useT();
  const app = useApp((s) => s.app);
  const locale = useApp((s) => s.settings.locale);
  const signOut = useApp((s) => s.appSignOut);
  const sync = useApp((s) => s.appSyncNow);
  const updateProfile = useApp((s) => s.appUpdateProfile);
  const [name, setName] = useState(app.user?.name ?? '');
  const [password, setPassword] = useState('');
  const user = app.user!;
  return (
    <div className="space-y-3" data-testid="app-signed-in">
      <p className="text-sm">
        {t('signedInAs')}{' '}
        <strong data-testid="app-user-email">
          {user.name ? `${user.name} · ` : ''}
          {user.email}
        </strong>
        {user.provider && user.provider !== 'email' ? ` (${user.provider})` : ''}
      </p>
      <p className="text-xs text-muted-foreground">{t('syncedPrefs')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          disabled={app.busy !== null}
          onClick={() => void sync()}
          data-testid="app-sync"
        >
          {app.busy === 'sync' && <Loader2 className="animate-spin" />} {t('syncNow')}
        </Button>
        <span className="text-xs text-muted-foreground">
          {t('lastSync')}: {app.lastSyncAt ? new Date(app.lastSyncAt).toLocaleString(locale) : '—'}
        </span>
        <Button
          size="sm"
          className="ml-auto"
          onClick={() => void signOut()}
          data-testid="app-signout"
        >
          {t('signOut')}
        </Button>
      </div>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void updateProfile({ name });
        }}
      >
        <input
          className={`${INPUT} sm:w-56`}
          placeholder={t('yourName')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" variant="outline" disabled={app.busy !== null}>
          {t('saveName')}
        </Button>
      </form>
      {user.provider === 'email' && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void updateProfile({ password }).then((ok) => ok && setPassword(''));
          }}
        >
          <input
            type="password"
            autoComplete="new-password"
            className={`${INPUT} sm:w-56`}
            placeholder={t('newAccountPassword')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button
            type="submit"
            variant="outline"
            disabled={app.busy !== null || password.length < 8}
          >
            {t('changeAccountPassword')}
          </Button>
        </form>
      )}
    </div>
  );
}

function SignedOut() {
  const t = useT();
  const app = useApp((s) => s.app);
  const signIn = useApp((s) => s.appSignIn);
  const signUp = useApp((s) => s.appSignUp);
  const social = useApp((s) => s.appSignInSocial);
  const recover = useApp((s) => s.appRecover);
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const busy = app.busy !== null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = mode === 'in' ? await signIn(email, password) : await signUp(email, password, name);
    if (ok) setPassword('');
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-1" role="tablist">
        {(['in', 'up'] as const).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            data-testid={`app-mode-${m}`}
            className={`h-8 rounded-md px-3 text-sm ${mode === m ? 'bg-muted font-medium' : 'text-muted-foreground'}`}
          >
            {m === 'in' ? t('signIn') : t('signUp')}
          </button>
        ))}
      </div>
      <form onSubmit={(e) => void submit(e)} className="space-y-2">
        {mode === 'up' && (
          <input
            className={INPUT}
            placeholder={t('yourName')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            data-testid="app-name"
          />
        )}
        <input
          type="email"
          autoComplete="email"
          className={INPUT}
          placeholder={t('email')}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          data-testid="app-email"
        />
        <input
          type="password"
          autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
          className={INPUT}
          placeholder={t('password')}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          data-testid="app-password"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            variant="primary"
            disabled={busy || !email.trim() || !password}
            data-testid="app-submit"
          >
            {app.busy === 'auth' && <Loader2 className="animate-spin" />}
            {mode === 'in' ? t('signIn') : t('signUp')}
          </Button>
          {mode === 'in' && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !email.trim()}
              onClick={() => void recover(email)}
              data-testid="app-recover"
            >
              {t('forgotAccountPassword')}
            </Button>
          )}
        </div>
      </form>
      {app.needsConfirmation && (
        <p role="status" className="text-sm text-primary" data-testid="app-confirm">
          {t('confirmEmailSent')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">{t('orContinueWith')}</span>
        {SOCIAL.map(({ id, label }) => (
          <Button
            key={id}
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void social(id)}
            data-testid={`app-social-${id}`}
          >
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function AppAccountCard() {
  const t = useT();
  const configured = useApp((s) => s.appConfigured());
  const user = useApp((s) => s.app.user);
  return (
    <section
      className="space-y-3 rounded-lg border border-primary/40 bg-panel p-4"
      data-testid="app-account"
    >
      <header className="flex items-center gap-2">
        <UserRound className="size-4 text-primary" />
        <h3 className="font-medium">{t('appAccount')}</h3>
      </header>
      <p className="text-xs text-muted-foreground">{t('appAccountIntro')}</p>
      {user ? <SignedIn /> : configured ? <SignedOut /> : null}
      {!user && <ServerSettings />}
    </section>
  );
}
