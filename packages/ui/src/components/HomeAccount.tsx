import { Lock, LockOpen, UserRound } from 'lucide-react';
import { useApp, useT } from '../context';
import { Button } from './ui/button';

/** Resumo da conta na página inicial: quem está conectado e o cofre dos serviços. */
export function HomeAccount({ onManage }: { onManage: () => void }) {
  const t = useT();
  const user = useApp((s) => s.app.user);
  const vault = useApp((s) => s.vault);
  const projects = useApp((s) => s.projects.length);

  return (
    <section
      className="rounded-lg border border-border bg-panel p-4 text-sm"
      data-testid="home-account"
      aria-labelledby="home-account-title"
    >
      <h2 id="home-account-title" className="mb-3 text-lg font-medium">
        {t('homeAccount')}
      </h2>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <UserRound className="size-5" />
        </span>
        <div className="min-w-0">
          {user ? (
            <>
              <p className="truncate font-medium" data-testid="home-account-name">
                {user.name || user.email}
              </p>
              {user.name && <p className="truncate text-xs text-muted-foreground">{user.email}</p>}
            </>
          ) : (
            <p className="text-muted-foreground" data-testid="home-account-guest">
              {t('homeAccountGuest')}
            </p>
          )}
        </div>
      </div>
      <dl className="mt-3 space-y-1 text-xs text-muted-foreground">
        <div className="flex justify-between gap-2">
          <dt>{t('projects')}</dt>
          <dd data-testid="home-count">
            {projects} {t('homeProjectsCount')}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>{t('homeVault')}</dt>
          <dd className="inline-flex items-center gap-1">
            {vault.unlocked ? <LockOpen className="size-3.5" /> : <Lock className="size-3.5" />}
            {vault.unlocked ? t('unlocked') : t('locked')}
          </dd>
        </div>
      </dl>
      <Button className="mt-3 w-full" onClick={onManage} data-testid="home-manage-account">
        {user ? t('homeManageAccount') : t('homeSignIn')}
      </Button>
    </section>
  );
}
