import autor from '../assets/autor.png';
import { CHANGELOG } from '../data/changelog';
import { useApp } from '../context';
import { Dialog } from './ui/dialog';

const SITE = 'https://brunohdmacedo.tech/capivatex';
const RELEASES = 'https://github.com/brunohdmacedo/capivatex/releases/latest';
const LINKS: [string, string][] = [
  ['brunohdmacedo.tech', 'https://brunohdmacedo.tech/'],
  ['Capivatech', 'https://capivatech.github.io/'],
  ['Lattes', 'http://lattes.cnpq.br/7842985016416991'],
  ['ORCID', 'https://orcid.org/0000-0002-8152-0950'],
  ['Google Scholar', 'https://scholar.google.com/citations?user=zl-LdTMAAAAJ&hl=pt-BR'],
  ['GitHub', 'https://bit.ly/47dlUt0'],
];
const SCOPE_LABEL = { app: 'Aplicativo', site: 'Site' } as const;

/** "Sobre e novidades": o autor e o histórico de atualizações (mesma fonte do site). */
export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const openExternal = useApp((s) => s.openExternal);
  const link = (label: string, url: string) => (
    <a
      key={url}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="rounded-full border border-border px-3 py-1 text-xs hover:border-primary hover:text-primary"
      onClick={(e) => {
        e.preventDefault();
        void openExternal(url);
      }}
    >
      {label}
    </a>
  );
  return (
    <Dialog open={open} onClose={onClose} title="Sobre e novidades" testId="about-dialog">
      <section className="flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
        <img
          src={autor}
          alt="Foto de Bruno H. D. Macedo"
          width={112}
          height={112}
          className="size-28 shrink-0 rounded-xl border border-border object-contain"
          draggable={false}
        />
        <div className="min-w-0 space-y-2">
          <h3 className="text-lg font-semibold">Bruno H. D. Macedo</h3>
          <p className="text-sm text-muted-foreground">
            Engenharia Física e mestrado em Física Aplicada · PPGFISA · UNILA · Foz do Iguaçu,
            Brasil
          </p>
          <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
            {link('E-mail', 'mailto:brunohdmacedo@gmail.com')}
            {LINKS.map(([l, u]) => link(l, u))}
          </div>
        </div>
      </section>
      <p className="mt-4 text-xs text-muted-foreground">
        © {new Date().getFullYear()} Capivatech por Bruno H. D. Macedo · código livre sob AGPL-3.0 ·
        sem telemetria · {link('site do CapivaTeX', SITE)} · {link('baixar', RELEASES)}
      </p>
      <p className="mt-3 text-sm" data-testid="app-version">
        Versão ativa: <strong>{CHANGELOG[0]?.version}</strong> · {CHANGELOG[0]?.date}
      </p>
      <h3 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Novidades
      </h3>
      <ol className="space-y-3" data-testid="changelog-list">
        {CHANGELOG.map((e) => (
          <li key={e.version} className="rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="rounded-full border border-border px-2 text-xs text-primary">
                {e.version}
              </span>
              <strong className="text-sm">{e.title}</strong>
              <time dateTime={e.date} className="text-xs text-muted-foreground">
                {e.date}
              </time>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {e.scope.map((s) => SCOPE_LABEL[s]).join(' · ')}
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {e.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}
