import { UpdatePopup, VersionChip } from './VersionChip';
import { SiteMenu } from './SiteMenu';
import logo from '../assets/logo.svg';
import { BookOpen, Home as HomeIcon, Info, Lock, LockOpen, Search, UserRound } from 'lucide-react';
import type { TemplateId } from 'capivatex-templates';
import { useEffect, useState } from 'react';
import { useApp, useT } from '../context';
import { cn } from '../lib/cn';
import { AccountsPage } from './AccountsPage';
import { TutorialsPage } from '../tutorials/TutorialsPage';
import { CHANGELOG } from '../data/changelog';
import { AboutDialog } from './AboutDialog';
import { HomeAccount } from './HomeAccount';
import { HomeBackground } from './HomeBackground';
import { NewProjectDialog } from './NewProjectDialog';
import { ProjectPicker } from './ProjectPicker';
import { RemoteReposDialog } from './RemoteReposDialog';
import { TemplateGallery } from './TemplateGallery';

type Page = 'home' | 'accounts' | 'tutorials';

function ExternalLink({
  href,
  open,
  children,
}: {
  href: string;
  open: (url: string) => Promise<void>;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="underline-offset-2 hover:text-primary hover:underline"
      onClick={(e) => {
        e.preventDefault();
        void open(href);
      }}
    >
      {children}
    </a>
  );
}

/** Página inicial: projetos e pastas, e a página de contas (login nos serviços). */
export function Home() {
  const t = useT();
  const kind = useApp((s) => s.platformKind);
  const vault = useApp((s) => s.vault);
  const appUser = useApp((s) => s.app.user);
  const openExternal = useApp((s) => s.openExternal);
  const [page, setPage] = useState<Page>('home');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [startTemplate, setStartTemplate] = useState<TemplateId>('article');
  const openNew = (id: TemplateId) => {
    setStartTemplate(id);
    setCreating(true);
  };

  useEffect(() => {
    document.title = 'CapivaTeX';
  }, []);

  const tabs: { id: Page; label: string; icon: typeof HomeIcon }[] = [
    { id: 'home', label: t('home'), icon: HomeIcon },
    { id: 'tutorials', label: t('tutorials'), icon: BookOpen },
    { id: 'accounts', label: t('accounts'), icon: UserRound },
  ];

  return (
    <div className="dark relative flex h-full flex-col bg-background text-foreground">
      <HomeBackground />
      <header className="relative z-20 flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-border bg-panel/70 px-4 py-2 backdrop-blur sm:px-8">
        <div className="flex items-center gap-3">
          <img src={logo} alt="" className="size-9" draggable={false} />
          <div className="leading-tight">
            <h1 className="text-lg font-semibold tracking-tight">CapivaTeX</h1>
            <p className="text-xs text-muted-foreground">LaTeX online & offline</p>
          </div>
        </div>
        <nav className="flex gap-1" aria-label="Principal">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setPage(id)}
              aria-current={page === id ? 'page' : undefined}
              data-testid={`nav-${id}`}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm transition-colors pointer-coarse:h-11',
                page === id
                  ? 'bg-muted font-medium text-foreground'
                  : 'text-muted-foreground hover:bg-muted/60',
              )}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </nav>
        <SiteMenu className="ml-auto" />
        <span
          className="flex items-center gap-1.5 text-xs text-muted-foreground"
          data-testid="vault-badge"
        >
          {appUser && (
            <span className="mr-2 truncate text-foreground" data-testid="home-user">
              {appUser.name || appUser.email}
            </span>
          )}
          {vault.unlocked ? <LockOpen className="size-3.5" /> : <Lock className="size-3.5" />}
          {vault.unlocked ? t('unlocked') : t('locked')}
        </span>
      </header>

      <UpdatePopup />
      <main className="relative z-10 min-h-0 flex-1 overflow-auto p-4 sm:p-8">
        <div className="mx-auto w-full max-w-6xl animate-fade-in">
          {page === 'home' ? (
            <>
              <div className="relative mb-6">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('homeSearch')}
                  aria-label={t('homeSearch')}
                  data-testid="home-search"
                  className="h-11 w-full rounded-lg border border-border bg-panel pl-10 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
                <div className="min-w-0 space-y-8">
                  <ProjectPicker
                    query={query}
                    onNew={() => openNew('article')}
                    onRemote={() => setRemoteOpen(true)}
                  />
                  <TemplateGallery query={query} onPick={openNew} />
                </div>
                <aside className="order-first space-y-4 lg:order-none">
                  <div className="lg:sticky lg:top-0 space-y-4">
                    <HomeAccount onManage={() => setPage('accounts')} />
                    <section className="flex items-start gap-3 rounded-lg border border-border bg-panel p-4 text-sm">
                      <Info className="mt-0.5 size-4 shrink-0 text-primary" />
                      <div className="space-y-1">
                        <h2 className="font-medium">{t('homeWhere')}</h2>
                        <p className="text-xs text-muted-foreground">
                          {kind === 'desktop' ? t('homeWhereDesktop') : t('homeWhereWeb')}
                        </p>
                      </div>
                    </section>
                  </div>
                </aside>
              </div>
              <RemoteReposDialog open={remoteOpen} onClose={() => setRemoteOpen(false)} />
              <NewProjectDialog
                open={creating}
                onClose={() => setCreating(false)}
                initialTemplate={startTemplate}
              />
            </>
          ) : page === 'tutorials' ? (
            <TutorialsPage />
          ) : (
            <AccountsPage />
          )}
        </div>
      </main>
      <footer
        className="relative z-10 flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-border bg-panel/70 px-4 py-2 text-center text-xs text-muted-foreground backdrop-blur"
        data-testid="home-credits"
      >
        <VersionChip />
        <span aria-hidden="true">·</span>
        <span>
          © {new Date().getFullYear()}{' '}
          <ExternalLink href="https://capivatech.github.io/" open={openExternal}>
            Capivatech
          </ExternalLink>{' '}
          por{' '}
          <ExternalLink href="https://brunohdmacedo.tech/" open={openExternal}>
            Bruno H. D. Macedo
          </ExternalLink>
        </span>
        <span aria-hidden="true">·</span>
        <ExternalLink href="https://brunohdmacedo.tech/capivatex" open={openExternal}>
          Site do CapivaTeX
        </ExternalLink>
        <span aria-hidden="true">·</span>
        <ExternalLink href="https://github.com/brunohdmacedo/capivatex" open={openExternal}>
          GitHub
        </ExternalLink>
        <span aria-hidden="true">·</span>
        <ExternalLink
          href="https://github.com/brunohdmacedo/capivatex/releases/latest"
          open={openExternal}
        >
          Baixar
        </ExternalLink>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => setAboutOpen(true)}
          data-testid="open-about"
          className="underline-offset-2 hover:text-primary hover:underline"
        >
          Sobre e novidades · {CHANGELOG[0]?.version}
        </button>
        <span aria-hidden="true">·</span>
        <span>AGPL-3.0 · sem telemetria</span>
      </footer>
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
