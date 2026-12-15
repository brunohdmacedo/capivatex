import { Copy, Users } from 'lucide-react';
import { useState } from 'react';
import { useApp, useT } from '../context';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

const INPUT =
  'w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary/40';
const SIGNALING_KEY = 'capivatex.collab.signaling.v1';

export function CollabDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const collab = useApp((s) => s.collab);
  const host = useApp((s) => s.collabHost);
  const join = useApp((s) => s.collabJoin);
  const stop = useApp((s) => s.collabStop);
  const [signaling, setSignaling] = useState(() => localStorage.getItem(SIGNALING_KEY) ?? '');
  const [code, setCode] = useState('');
  const active = collab.status !== 'off';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('collab')}
      testId="collab-dialog"
      className="max-w-lg"
    >
      <div className="space-y-3 p-4 text-sm">
        <p className="text-muted-foreground">{t('collabIntro')}</p>
        {active ? (
          <div className="space-y-3">
            <p data-testid="collab-status">
              <Users className="mr-1 inline size-4" />
              {collab.status === 'on' ? t('collabConnected') : t('collabConnecting')} ·{' '}
              <span data-testid="collab-peers">{collab.peers}</span> {t('collabPeers')}
            </p>
            {collab.invite && (
              <div className="space-y-1">
                <label className="text-xs font-medium">{t('collabInvite')}</label>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={collab.invite}
                    className={INPUT}
                    data-testid="collab-invite"
                  />
                  <Button
                    size="icon"
                    title={t('copy')}
                    aria-label={t('copy')}
                    onClick={() => void navigator.clipboard?.writeText(collab.invite ?? '')}
                  >
                    <Copy />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">{t('collabInviteWarn')}</p>
              </div>
            )}
            <Button onClick={stop} data-testid="collab-stop">
              {t('collabStop')}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <section className="space-y-2">
              <h3 className="font-medium">{t('collabHost')}</h3>
              <label className="block text-xs text-muted-foreground" htmlFor="collab-signaling">
                {t('collabSignaling')}
              </label>
              <input
                id="collab-signaling"
                className={INPUT}
                value={signaling}
                placeholder="wss://…"
                onChange={(e) => setSignaling(e.target.value)}
                data-testid="collab-signaling"
              />
              <Button
                onClick={() => {
                  localStorage.setItem(SIGNALING_KEY, signaling);
                  void host(signaling);
                }}
                data-testid="collab-host"
              >
                {t('collabStart')}
              </Button>
            </section>
            <section className="space-y-2">
              <h3 className="font-medium">{t('collabJoin')}</h3>
              <p className="text-xs text-muted-foreground">{t('collabJoinWarn')}</p>
              <input
                className={INPUT}
                value={code}
                placeholder="capivatex1.…"
                onChange={(e) => setCode(e.target.value)}
                data-testid="collab-code"
              />
              <Button onClick={() => void join(code)} data-testid="collab-join">
                {t('collabEnter')}
              </Button>
            </section>
          </div>
        )}
      </div>
    </Dialog>
  );
}
