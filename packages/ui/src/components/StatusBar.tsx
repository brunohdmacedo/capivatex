import { VersionChip } from './VersionChip';
import { AlertCircle, AlertTriangle, Cloud, CloudOff } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { summarizeLog } from 'capivatex-core';
import { useApp, useT } from '../context';

const subscribe = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};

type Props = { onToggleLogs: () => void };

export function StatusBar({ onToggleLogs }: Props) {
  const t = useT();
  const entries = useApp((s) => s.entries);
  const status = useApp((s) => s.compileStatus);
  const result = useApp((s) => s.result);
  const mainFile = useApp((s) => s.mainFile);
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  const counts = summarizeLog(entries);

  return (
    <footer className="flex h-7 shrink-0 items-center gap-3 border-t border-border bg-panel px-3 text-xs text-muted-foreground">
      <VersionChip inline />
      <button
        onClick={onToggleLogs}
        className="flex items-center gap-2 rounded px-1 hover:bg-muted"
        data-testid="toggle-logs"
      >
        <span className="flex items-center gap-1 text-danger">
          <AlertCircle className="size-3.5" />
          {counts.error}
        </span>
        <span className="flex items-center gap-1 text-warning">
          <AlertTriangle className="size-3.5" />
          {counts.warning}
        </span>
      </button>
      {mainFile && <span className="font-mono">★ {mainFile}</span>}
      {status === 'success' && result && (
        <span data-testid="compile-ok">
          {t('compileOk')} {(result.durationMs / 1000).toFixed(1)}s
        </span>
      )}
      {status === 'error' && (
        <span className="text-danger" data-testid="compile-failed">
          {t('compileFailed')}
        </span>
      )}
      <span className="ml-auto flex items-center gap-1">
        {online ? <Cloud className="size-3.5" /> : <CloudOff className="size-3.5 text-warning" />}
        {online ? t('online') : t('offline')}
      </span>
    </footer>
  );
}
