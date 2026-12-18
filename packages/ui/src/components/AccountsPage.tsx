import { Cloud, GitBranch, KeyRound, Loader2, Lock, LockOpen, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { OAUTH_SERVICES, type AccountId } from '../accountActions';
import { useApp, useT } from '../context';
import { redirectHint } from '../lib/redirect';
import { AppAccountCard } from './AppAccountCard';
import { Button } from './ui/button';

const INPUT =
  'h-9 w-full min-w-0 rounded-md border border-border bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-primary/40';
const MIN_PASSWORD = 8;

function PasswordForm({
  title,
  help,
  submitLabel,
  confirm,
  onSubmit,
  busy,
  children,
}: {
  title: string;
  help?: string;
  submitLabel: string;
  confirm: boolean;
  onSubmit: (password: string) => Promise<boolean>;
  busy: boolean;
  children?: ReactNode;
}) {
  const t = useT();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (confirm && password.length < MIN_PASSWORD) return setProblem(t('passwordShort'));
    if (confirm && password !== repeat) return setProblem(t('passwordMismatch'));
    setProblem(null);
    if (await onSubmit(password)) {
      setPassword('');
      setRepeat('');
    }
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="space-y-3 rounded-lg border border-border bg-panel p-4"
    >
      <h3 className="flex items-center gap-2 font-medium">
        <ShieldCheck className="size-4 text-primary" /> {title}
      </h3>
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
      <input
        type="password"
        autoComplete={confirm ? 'new-password' : 'current-password'}
        className={INPUT}
        placeholder={t('masterPassword')}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        data-testid="vault-password"
        data-autofocus
      />
      {confirm && (
        <input
          type="password"
          autoComplete="new-password"
          className={INPUT}
          placeholder={t('confirmPassword')}
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          data-testid="vault-confirm"
        />
      )}
      {problem && (
        <p role="alert" className="text-xs text-danger" data-testid="vault-problem">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          variant="primary"
          disabled={busy || !password}
          data-testid="vault-submit"
        >
          {busy && <Loader2 className="animate-spin" />}
          {submitLabel}
        </Button>
        {children}
      </div>
    </form>
  );
}

function AccountCard({
  id,
  icon,
  name,
  note,
  children,
}: {
  id: AccountId;
  icon: ReactNode;
  name: string;
  note: string;
  children: ReactNode;
}) {
  const t = useT();
  const label = useApp((s) => s.vault.accounts[id]);
  const disconnect = useApp((s) => s.accountDisconnect);
  const busy = useApp((s) => s.vault.busy === id);
  return (
    <section
      className="space-y-3 rounded-lg border border-border bg-panel p-4"
      data-testid={`account-${id}`}
    >
      <header className="flex items-center gap-2">
        <span className="text-muted-foreground">{icon}</span>
        <h3 className="font-medium">{name}</h3>
        <span
          className={`ml-auto rounded-full px-2 py-0.5 text-xs ${label ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'}`}
          data-testid={`account-${id}-status`}
        >
          {label
            ? `${t('connected')}${label === 'conectado' ? '' : ` · ${label}`}`
            : t('notConnected')}
        </span>
      </header>
      <p className="text-xs text-muted-foreground">{note}</p>
      {label ? (
        <Button
          size="sm"
          disabled={busy}
          onClick={() => void disconnect(id)}
          data-testid={`account-${id}-disconnect`}
        >
          {t('disconnect')}
        </Button>
      ) : (
        children
      )}
    </section>
  );
}

/** Guarda um token colado (GitHub, Overleaf, OneDrive). */
function TokenField({ id, help }: { id: AccountId; help?: string }) {
  const t = useT();
  const save = useApp((s) => s.accountSaveToken);
  const [token, setToken] = useState('');
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save(id, token).then((ok) => ok && setToken(''));
      }}
    >
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
      <div className="flex gap-2">
        <input
          type="password"
          autoComplete="off"
          className={INPUT}
          placeholder={t('accessToken')}
          value={token}
          onChange={(e) => setToken(e.target.value)}
          data-testid={`account-${id}-token`}
        />
        <Button type="submit" disabled={!token.trim()} data-testid={`account-${id}-save`}>
          <KeyRound /> {t('saveToken')}
        </Button>
      </div>
    </form>
  );
}

function OAuthField({ id }: { id: 'github' | 'onedrive' }) {
  const t = useT();
  const kind = useApp((s) => s.platformKind);
  const key = id === 'github' ? 'githubClientId' : 'onedriveClientId';
  const clientId = useApp((s) => s.settings[key]);
  const update = useApp((s) => s.updateSettings);
  const configured = useApp((s) => s.accountConfigured(id));
  const connect = useApp((s) => s.accountConnect);
  const busy = useApp((s) => s.vault.busy === id);
  return (
    <div className="space-y-2">
      <label className="block space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t('oauthClientId')}
        </span>
        <input
          className={INPUT}
          value={clientId}
          onChange={(e) => update({ [key]: e.target.value })}
          data-testid={`account-${id}-client-id`}
        />
      </label>
      <p className="text-xs">
        {t('driveRedirectHint')}: <code className="font-mono">{redirectHint(kind)}</code>
      </p>
      <Button
        variant="primary"
        disabled={busy || !configured}
        onClick={() => void connect(id)}
        data-testid={`account-${id}-connect`}
      >
        {busy && <Loader2 className="animate-spin" />}
        {t('signInWith')} {OAUTH_SERVICES[id].label}
      </Button>
    </div>
  );
}

function DriveField() {
  const t = useT();
  const kind = useApp((s) => s.platformKind);
  const clientId = useApp((s) => s.settings.driveClientId);
  const update = useApp((s) => s.updateSettings);
  const configured = useApp((s) => s.driveConfigured());
  const connect = useApp((s) => s.driveConnect);
  const busy = useApp((s) => s.drive.busy === 'connect');
  return (
    <div className="space-y-2">
      <label className="block space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t('driveClientId')}
        </span>
        <input
          className={INPUT}
          value={clientId}
          placeholder="1234-abc.apps.googleusercontent.com"
          onChange={(e) => update({ driveClientId: e.target.value })}
          data-testid="account-drive-client-id"
        />
      </label>
      <p className="text-xs">
        {t('driveRedirectHint')}: <code className="font-mono">{redirectHint(kind)}</code>
      </p>
      <Button
        variant="primary"
        disabled={busy || !configured}
        onClick={() => void connect()}
        data-testid="account-drive-connect"
      >
        {busy && <Loader2 className="animate-spin" />}
        {t('signInWith')} Google
      </Button>
    </div>
  );
}

function ChangePassword() {
  const t = useT();
  const change = useApp((s) => s.vaultChangePassword);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  if (!open) {
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        {t('changePassword')}
      </Button>
    );
  }
  return (
    <form
      className="flex w-full flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void change(current, next).then((ok) => {
          if (!ok) return;
          setOpen(false);
          setCurrent('');
          setNext('');
        });
      }}
    >
      <input
        type="password"
        className={`${INPUT} sm:w-48`}
        placeholder={t('currentPassword')}
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
      />
      <input
        type="password"
        className={`${INPUT} sm:w-48`}
        placeholder={t('newPassword')}
        value={next}
        onChange={(e) => setNext(e.target.value)}
      />
      <Button type="submit" disabled={!current || next.length < MIN_PASSWORD}>
        {t('save')}
      </Button>
    </form>
  );
}

export function AccountsPage() {
  const t = useT();
  const vault = useApp((s) => s.vault);
  const kind = useApp((s) => s.platformKind);
  const create = useApp((s) => s.vaultCreate);
  const unlock = useApp((s) => s.vaultUnlock);
  const lock = useApp((s) => s.vaultLock);
  const reset = useApp((s) => s.vaultReset);
  const busy = vault.busy === 'vault';

  return (
    <div className="space-y-4" data-testid="accounts-page">
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Lock className="mt-0.5 size-4 shrink-0" />
        {t('accountsIntro')}
      </p>

      {!vault.exists && (
        <PasswordForm
          title={t('vaultCreateTitle')}
          help={t('vaultCreateHelp')}
          submitLabel={t('createVault')}
          confirm
          busy={busy}
          onSubmit={create}
        />
      )}

      {vault.exists && !vault.unlocked && (
        <PasswordForm
          title={t('unlockTitle')}
          submitLabel={t('unlock')}
          confirm={false}
          busy={busy}
          onSubmit={unlock}
        >
          <Button
            type="button"
            size="sm"
            onClick={() => window.confirm(t('resetConfirm')) && reset()}
            data-testid="vault-reset"
          >
            {t('forgotPassword')}
          </Button>
        </PasswordForm>
      )}

      {vault.unlocked && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 text-sm text-primary">
              <LockOpen className="size-4" /> {t('unlocked')}
            </span>
            <Button size="sm" onClick={lock} data-testid="vault-lock">
              <Lock /> {t('lockVault')}
            </Button>
            <ChangePassword />
          </div>
          <AppAccountCard />
          <div className="grid gap-3 md:grid-cols-2">
            <AccountCard
              id="drive"
              icon={<Cloud className="size-4" />}
              name="Google Drive"
              note={t('driveUse')}
            >
              <DriveField />
            </AccountCard>
            <AccountCard
              id="github"
              icon={<GitBranch className="size-4" />}
              name="GitHub"
              note={t('githubUse')}
            >
              {kind === 'desktop' ? <OAuthField id="github" /> : null}
              <TokenField
                id="github"
                help={kind === 'desktop' ? t('orPasteToken') : t('githubWebNote')}
              />
            </AccountCard>
            <AccountCard
              id="onedrive"
              icon={<Cloud className="size-4" />}
              name="OneDrive"
              note={t('onedriveUse')}
            >
              <OAuthField id="onedrive" />
            </AccountCard>
            <AccountCard
              id="overleaf"
              icon={<KeyRound className="size-4" />}
              name="Overleaf"
              note={t('overleafUse')}
            >
              <TokenField id="overleaf" help={t('overleafHelp')} />
            </AccountCard>
          </div>
        </>
      )}
    </div>
  );
}
