import {
  ArrowDownToLine,
  ArrowUpFromLine,
  GitCommitHorizontal,
  History,
  Loader2,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { remoteHost, type GitCommitInfo } from 'capivatex-sync';
import { useApp, useT } from '../context';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

const INPUT =
  'h-8 w-full min-w-0 rounded-md border border-border bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-primary/40';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

function AuthorSection() {
  const t = useT();
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  return (
    <Section title={t('gitAuthor')}>
      <div className="grid grid-cols-2 gap-2">
        <input
          className={INPUT}
          placeholder={t('gitName')}
          value={settings.gitName}
          onChange={(e) => update({ gitName: e.target.value })}
          data-testid="git-name"
        />
        <input
          className={INPUT}
          type="email"
          placeholder={t('gitEmail')}
          value={settings.gitEmail}
          onChange={(e) => update({ gitEmail: e.target.value })}
          data-testid="git-email"
        />
      </div>
    </Section>
  );
}

function ChangesSection() {
  const t = useT();
  const git = useApp((s) => s.git);
  const commit = useApp((s) => s.gitCommit);
  const [message, setMessage] = useState('');
  return (
    <Section title={`${t('gitChanges')} (${git.changes.length})`}>
      {git.changes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('gitNoChanges')}</p>
      ) : (
        <ul className="max-h-32 overflow-auto font-mono text-xs" data-testid="git-changes">
          {git.changes.map((c) => (
            <li key={c.path} className="flex gap-2">
              <span className="w-16 shrink-0 text-muted-foreground">{t(c.change)}</span>
              <span className="truncate">{c.path}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          className={INPUT}
          placeholder={t('gitMessage')}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          data-testid="git-message"
        />
        <Button
          variant="primary"
          disabled={git.busy !== null || git.changes.length === 0}
          onClick={() => void commit(message).then((ok) => ok && setMessage(''))}
          data-testid="git-commit"
        >
          <GitCommitHorizontal />
          {t('gitCommit')}
        </Button>
      </div>
    </Section>
  );
}

function RemoteSection() {
  const t = useT();
  const git = useApp((s) => s.git);
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const isWeb = useApp((s) => s.platformKind === 'web');
  const setRemote = useApp((s) => s.gitSetRemote);
  const setCredentials = useApp((s) => s.setGitCredentials);
  const push = useApp((s) => s.gitPush);
  const pull = useApp((s) => s.gitPull);
  const canSync = useApp((s) => s.gitCanSync());
  const host = remoteHost(git.remote);
  const [url, setUrl] = useState(git.remote ?? '');
  const [username, setUsername] = useState('');
  const [token, setToken] = useState('');
  useEffect(() => setUrl(git.remote ?? ''), [git.remote]);

  return (
    <Section title={t('gitRemote')}>
      <div className="flex gap-2">
        <input
          className={INPUT}
          placeholder="https://github.com/usuario/projeto.git"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          data-testid="git-remote"
        />
        <Button
          disabled={git.busy !== null || !url.trim() || url.trim() === git.remote}
          onClick={() => void setRemote(url)}
        >
          {t('gitSave')}
        </Button>
      </div>
      {isWeb && (
        <div className="space-y-1">
          <input
            className={INPUT}
            placeholder={`${t('gitProxy')} (https://…)`}
            value={settings.gitCorsProxy}
            onChange={(e) => update({ gitCorsProxy: e.target.value })}
            data-testid="git-proxy"
          />
          <p className="text-xs text-warning">{t('gitProxyNote')}</p>
        </div>
      )}
      {git.hasCredentials ? (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('gitToken')} ✓</span>
          <Button size="sm" onClick={() => setCredentials(null)}>
            {t('gitForget')}
          </Button>
        </div>
      ) : (
        <form
          className="grid grid-cols-[1fr_1fr_auto] gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setCredentials({ username: username.trim() || undefined, token });
            setToken('');
          }}
        >
          <input
            className={INPUT}
            placeholder={t('gitUser')}
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <input
            className={INPUT}
            type="password"
            autoComplete="off"
            placeholder={t('gitToken')}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            data-testid="git-token"
          />
          <Button type="submit" disabled={!token.trim()}>
            {t('gitUseCredentials')}
          </Button>
        </form>
      )}
      <p className="text-xs text-muted-foreground">{t('gitTokenNote')}</p>
      {host && (
        <p className="text-xs" data-testid="git-host">
          {t('gitTokenGoesTo')}: <strong className="font-mono">{host}</strong>
        </p>
      )}
      <div className="flex gap-2">
        <Button
          disabled={git.busy !== null || !git.remote || !git.hasCredentials || !canSync}
          onClick={() => void pull()}
          data-testid="git-pull"
        >
          {git.busy === 'pull' ? <Loader2 className="animate-spin" /> : <ArrowDownToLine />}
          {t('gitPull')}
        </Button>
        <Button
          disabled={git.busy !== null || !git.remote || !git.hasCredentials || !canSync}
          onClick={() => void push()}
          data-testid="git-push"
        >
          {git.busy === 'push' ? <Loader2 className="animate-spin" /> : <ArrowUpFromLine />}
          {t('gitPush')}
        </Button>
      </div>
    </Section>
  );
}

function HistoryEntry({ oid, message, author, timestamp }: GitCommitInfo) {
  const t = useT();
  const locale = useApp((s) => s.settings.locale);
  const filesIn = useApp((s) => s.gitFilesIn);
  const restore = useApp((s) => s.gitRestore);
  const busy = useApp((s) => s.git.busy !== null);
  const [files, setFiles] = useState<string[] | null>(null);
  return (
    <li className="rounded-md px-2 py-1.5 hover:bg-muted/60">
      <button
        type="button"
        className="flex w-full items-baseline gap-2 text-left"
        aria-expanded={files !== null}
        onClick={() => (files ? setFiles(null) : void filesIn(oid).then(setFiles))}
      >
        <span className="font-mono text-xs text-muted-foreground">{oid.slice(0, 7)}</span>
        <span className="min-w-0 flex-1 truncate text-sm">{message}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {author} · {new Date(timestamp * 1000).toLocaleString(locale)}
        </span>
      </button>
      {files && (
        <ul className="mt-1 space-y-0.5 pl-14 text-xs">
          {files.map((path) => (
            <li key={path} className="flex items-center gap-2">
              <span className="truncate font-mono">{path}</span>
              <button
                type="button"
                disabled={busy}
                className="text-primary hover:underline disabled:opacity-50"
                onClick={() => void restore(oid, path)}
              >
                {t('gitRestore')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function HistorySection() {
  const t = useT();
  const log = useApp((s) => s.git.log);
  return (
    <Section title={t('gitHistory')}>
      {log.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('gitNoHistory')}</p>
      ) : (
        <ul className="max-h-56 overflow-auto" data-testid="git-history">
          {log.map((c) => (
            <HistoryEntry key={c.oid} {...c} />
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Painel de versões: commits, histórico e push/pull (isomorphic-git). */
export function GitDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const git = useApp((s) => s.git);
  const loadGit = useApp((s) => s.loadGit);
  const init = useApp((s) => s.gitInit);
  useEffect(() => {
    if (open) void loadGit();
  }, [open, loadGit]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('git')}
      className="w-[min(94vw,40rem)]"
      testId="git-dialog"
    >
      <p className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
        <History className="size-4" />
        {git.isRepo && (
          <span>
            {t('gitBranch')}: {git.branch}
          </span>
        )}
        {git.busy && <Loader2 className="size-4 animate-spin" />}
      </p>
      {!git.isRepo ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{t('gitIntro')}</p>
          <Button
            variant="primary"
            disabled={git.busy !== null}
            onClick={() => void init()}
            data-testid="git-init"
          >
            {t('gitInit')}
          </Button>
        </div>
      ) : (
        <div className="max-h-[70vh] space-y-3 overflow-auto pr-1">
          <AuthorSection />
          <ChangesSection />
          <RemoteSection />
          <HistorySection />
        </div>
      )}
    </Dialog>
  );
}
