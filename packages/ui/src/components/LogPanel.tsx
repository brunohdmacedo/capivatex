import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Info,
  Lightbulb,
  Loader2,
  Wrench,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  isProjectFile,
  missingFileOf,
  suggestFor,
  summarizeLog,
  type LogEntry,
} from 'capivatex-core';
import { useApp, useT } from '../context';
import { cn } from '../lib/cn';
import { Button } from './ui/button';

const STYLE: Record<LogEntry['severity'], { icon: typeof Info; color: string }> = {
  error: { icon: AlertCircle, color: 'text-danger' },
  warning: { icon: AlertTriangle, color: 'text-warning' },
  info: { icon: Info, color: 'text-info' },
};

type Props = { onClose: () => void };

export function LogPanel({ onClose }: Props) {
  const t = useT();
  const entries = useApp((s) => s.entries);
  const result = useApp((s) => s.result);
  const jumpTo = useApp((s) => s.jumpTo);
  const canInstall = useApp((s) => s.packages.kind !== 'none' && s.settings.engine !== 'tectonic');
  const busy = useApp((s) => s.packages.busy);
  const installForFile = useApp((s) => s.installForFile);
  const compile = useApp((s) => s.compile);
  const applyFix = useApp((s) => s.applyFix);
  const fixMissing = async (file: string) => {
    if (await installForFile(file)) void compile();
  };
  const [showRaw, setShowRaw] = useState(false);
  const counts = summarizeLog(entries);

  return (
    <section className="flex h-full flex-col bg-panel" aria-label={t('logs')}>
      <div className="flex h-9 shrink-0 items-center gap-3 border-b border-border px-3 text-xs">
        <span className="font-semibold uppercase tracking-wide text-muted-foreground">
          {t('logs')}
        </span>
        <span className="text-danger" data-testid="error-count">
          {counts.error} {t('errors')}
        </span>
        <span className="text-warning">
          {counts.warning} {t('warnings')}
        </span>
        {result && (
          <span className="text-muted-foreground">{(result.durationMs / 1000).toFixed(1)}s</span>
        )}
        <label className="ml-auto flex items-center gap-1 text-muted-foreground">
          <input type="checkbox" checked={showRaw} onChange={(e) => setShowRaw(e.target.checked)} />
          {t('rawLog')}
        </label>
        <Button size="icon-sm" onClick={onClose} aria-label="Fechar">
          <X />
        </Button>
      </div>
      <div className="flex-1 overflow-auto">
        {showRaw ? (
          <pre className="whitespace-pre-wrap p-3 font-mono text-xs leading-relaxed text-muted-foreground">
            {result?.log}
          </pre>
        ) : entries.length === 0 ? (
          <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-primary" /> {t('noIssues')}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {entries.map((e, i) => {
              const { icon: Icon, color } = STYLE[e.severity];
              const location = e.line ? `${e.file ?? ''}:${e.line}` : e.file;
              const missing = canInstall ? missingFileOf(e) : null;
              const tip = suggestFor(e);
              return (
                <li key={`${i}-${e.message}`}>
                  <div className="flex items-start">
                    <button
                      onClick={() => void jumpTo(e.file, e.line)}
                      disabled={!e.line || !isProjectFile(e.file)}
                      className={cn(
                        'flex w-full items-start gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-muted disabled:cursor-default',
                      )}
                      title={e.raw}
                      data-testid={`log-entry-${e.severity}`}
                    >
                      <Icon className={cn('mt-0.5 size-4 shrink-0', color)} />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words">{e.message}</span>
                        {location && (
                          <span className="font-mono text-xs text-muted-foreground">
                            {location}
                          </span>
                        )}
                      </span>
                    </button>
                    {missing && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="m-1.5"
                        disabled={!!busy}
                        title={`${t('installPackageFor')} ${missing}`}
                        onClick={() => void fixMissing(missing)}
                        data-testid="install-missing"
                      >
                        {busy === missing ? <Loader2 className="animate-spin" /> : <Download />}
                        {t('installPackage')}
                      </Button>
                    )}
                  </div>
                  {tip && (
                    <div
                      className="mx-3 mb-2 ml-9 rounded-md border border-border bg-muted/40 p-2 text-xs"
                      data-testid="log-suggestion"
                    >
                      <p className="flex items-start gap-1.5">
                        <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-primary" />
                        <span>
                          <b>{tip.why}</b> {tip.fix}
                        </span>
                      </p>
                      {tip.fixes && tip.fixes.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {tip.fixes.map((f) => (
                            <Button
                              key={f.label}
                              size="sm"
                              variant="outline"
                              onClick={() => void applyFix(f, e)}
                              data-testid="log-fix"
                            >
                              <Wrench /> {f.label}
                            </Button>
                          ))}
                        </div>
                      )}
                      {tip.snippet && (
                        <div className="mt-1.5 flex items-start gap-2">
                          <pre className="min-w-0 flex-1 overflow-auto whitespace-pre-wrap rounded bg-background p-1.5 font-mono">
                            {tip.snippet}
                          </pre>
                          <Button
                            size="icon-sm"
                            variant="outline"
                            aria-label="Copiar"
                            onClick={() => void navigator.clipboard?.writeText(tip.snippet!)}
                          >
                            <Copy />
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
