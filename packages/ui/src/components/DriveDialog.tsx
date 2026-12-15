import { Cloud, Loader2, RefreshCw } from 'lucide-react';
import { useApp, useT } from '../context';
import { redirectHint } from '../lib/redirect';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

const INPUT =
  'h-8 w-full min-w-0 rounded-md border border-border bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-primary/40';

export function DriveDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const drive = useApp((s) => s.drive);
  const kind = useApp((s) => s.platformKind);
  const clientId = useApp((s) => s.settings.driveClientId);
  const update = useApp((s) => s.updateSettings);
  const configured = useApp((s) => s.driveConfigured());
  const connect = useApp((s) => s.driveConnect);
  const disconnect = useApp((s) => s.driveDisconnect);
  const link = useApp((s) => s.driveLink);
  const syncNow = useApp((s) => s.driveSyncNow);
  const locale = useApp((s) => s.settings.locale);
  const busy = drive.busy !== null;
  const report = drive.lastReport;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('drive')}
      className="w-[min(94vw,34rem)]"
      testId="drive-dialog"
    >
      <div className="space-y-3 text-sm">
        <p className="flex items-start gap-2 text-muted-foreground">
          <Cloud className="mt-0.5 size-4 shrink-0" />
          {t('driveIntro')}
        </p>

        {!drive.connected && (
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
                data-testid="drive-client-id"
              />
            </label>
            <p className="text-xs text-muted-foreground">{t('driveClientHelp')}</p>
            <p className="text-xs">
              {t('driveRedirectHint')}: <code className="font-mono">{redirectHint(kind)}</code>
            </p>
            <Button
              variant="primary"
              disabled={busy || !configured}
              onClick={() => void connect()}
              data-testid="drive-connect"
            >
              {drive.busy === 'connect' && <Loader2 className="animate-spin" />}
              {t('driveConnect')}
            </Button>
          </div>
        )}

        {drive.connected && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span>{t('driveConnected')} ✓</span>
              <Button size="sm" onClick={() => void disconnect()} data-testid="drive-disconnect">
                {t('driveDisconnect')}
              </Button>
            </div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={drive.linked}
                disabled={busy}
                onChange={(e) => void link(e.target.checked)}
                className="accent-[var(--primary)]"
                data-testid="drive-link"
              />
              {t('driveLink')}
            </label>
            <div className="flex items-center gap-3">
              <Button disabled={busy} onClick={() => void syncNow()} data-testid="drive-sync">
                {drive.busy === 'sync' ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                {t('driveSyncNow')}
              </Button>
              <span className="text-xs text-muted-foreground" data-testid="drive-status">
                {t('driveLastSync')}:{' '}
                {drive.lastSyncAt
                  ? new Date(drive.lastSyncAt).toLocaleString(locale)
                  : t('driveNever')}
              </span>
            </div>
            {report && (
              <p className="text-xs text-muted-foreground" data-testid="drive-report">
                {t('driveReport')
                  .replace('{u}', String(report.uploaded.length))
                  .replace('{d}', String(report.downloaded.length))
                  .replace('{c}', String(report.conflicts.length))}
              </p>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
