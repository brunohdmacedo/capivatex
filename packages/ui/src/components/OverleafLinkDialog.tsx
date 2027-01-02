import { Link2, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { parseOverleafProject } from 'capivatex-sync';
import { useApp, useT } from '../context';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

const INPUT =
  'h-8 w-full min-w-0 rounded-md border border-border bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-primary/40';

/**
 * Vincula o projeto aberto a um projeto do Overleaf (Git): cola o endereço ou o código, informa o
 * token (se não houver conta conectada) e envia. `created` = o projeto acabou de ser criado no
 * Overleaf a partir deste (mesmos arquivos), então trocar o conteúdo remoto é seguro.
 */
export function OverleafLinkDialog({
  open,
  onClose,
  created = false,
}: {
  open: boolean;
  onClose: () => void;
  created?: boolean;
}) {
  const t = useT();
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const busy = useApp((s) => s.git.busy);
  const link = useApp((s) => s.gitLinkOverleaf);
  const setCredentials = useApp((s) => s.setGitCredentials);
  const canSync = useApp((s) => s.gitCanSync());
  const hasAccount = useApp((s) => s.accountGitCredentials('https://git.overleaf.com/x') !== null);
  const [project, setProject] = useState('');
  const [token, setToken] = useState('');
  const [replace, setReplace] = useState(created);
  const lastError = useApp((s) => s.lastError);
  // Envio recusado por histórico diferente: deixa "Substituir" marcada para a próxima tentativa.
  useEffect(() => {
    if (open && /wrong branch|Puxe|Substituir/i.test(lastError ?? '')) setReplace(true);
  }, [open, lastError]);
  const id = parseOverleafProject(project);
  const needAuthor = !settings.gitName.trim() || !settings.gitEmail.trim();
  const ready = !!id && (hasAccount || token.trim() !== '') && !needAuthor && canSync;

  const submit = async () => {
    if (token.trim()) setCredentials({ token: token.trim() });
    const ok = await link(project, replace);
    setToken('');
    if (ok) onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('overleafLinkTitle')}
      className="w-[min(94vw,34rem)]"
      testId="overleaf-link-dialog"
    >
      <div className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          {created ? t('overleafLinkCreated') : t('overleafLinkIntro')}
        </p>
        <label className="block space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('overleafLinkProject')}
          </span>
          <input
            className={INPUT}
            placeholder="https://www.overleaf.com/project/64f…"
            value={project}
            onChange={(e) => setProject(e.target.value)}
            data-autofocus
            data-testid="overleaf-link-project"
          />
          {project.trim() !== '' && !id && (
            <span className="text-xs text-warning">{t('overleafLinkInvalid')}</span>
          )}
        </label>
        {hasAccount ? (
          <p className="text-xs text-muted-foreground">{t('overleafLinkAccountOk')}</p>
        ) : (
          <label className="block space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t('gitToken')}
            </span>
            <input
              className={INPUT}
              type="password"
              autoComplete="off"
              placeholder={t('overleafLinkTokenHint')}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              data-testid="overleaf-link-token"
            />
          </label>
        )}
        {needAuthor && (
          <div className="grid grid-cols-2 gap-2">
            <input
              className={INPUT}
              placeholder={t('gitName')}
              value={settings.gitName}
              onChange={(e) => update({ gitName: e.target.value })}
            />
            <input
              className={INPUT}
              type="email"
              placeholder={t('gitEmail')}
              value={settings.gitEmail}
              onChange={(e) => update({ gitEmail: e.target.value })}
            />
          </div>
        )}
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1"
            checked={replace}
            onChange={(e) => setReplace(e.target.checked)}
            data-testid="overleaf-link-replace"
          />
          <span>
            {t('overleafLinkReplace')}
            <span className="block text-xs text-muted-foreground">
              {t('overleafLinkReplaceNote')}
            </span>
          </span>
        </label>
        {!canSync && <p className="text-xs text-warning">{t('gitProxyNote')}</p>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button
            variant="primary"
            disabled={!ready || busy !== null}
            onClick={() => void submit()}
            data-testid="overleaf-link-go"
          >
            {busy === 'link' ? <Loader2 className="animate-spin" /> : <Link2 />}
            {t('overleafLinkGo')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
