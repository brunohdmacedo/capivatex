import { useEffect, useState, type FormEvent } from 'react';
import { TEMPLATES, type TemplateId } from 'capivatex-templates';
import { useApp, useT } from '../context';
import { cn } from '../lib/cn';
import { TEMPLATE_ICONS } from '../lib/templateIcons';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

const VALID_NAME = /^[\p{L}\p{N} _.-]{1,80}$/u;

export function isValidProjectName(name: string): boolean {
  const n = name.trim();
  return VALID_NAME.test(n) && !n.startsWith('.');
}

export function NewProjectDialog({
  open,
  onClose,
  initialTemplate = 'article',
}: {
  open: boolean;
  onClose: () => void;
  initialTemplate?: TemplateId;
}) {
  const t = useT();
  const locale = useApp((s) => s.settings.locale);
  const createProject = useApp((s) => s.createProject);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState<TemplateId>(initialTemplate);
  // Ao abrir (por exemplo a partir de um modelo da página inicial), parte do modelo indicado.
  useEffect(() => {
    if (open) setTemplate(initialTemplate);
  }, [open, initialTemplate]);
  const valid = isValidProjectName(name);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const files = TEMPLATES.find((x) => x.id === template)?.files;
    void createProject(name.trim(), files);
    setName('');
    onClose();
  };

  return (
    <Dialog open={open} onClose={onClose} title={t('newProject')} testId="new-project-dialog">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{t('projectName')}</span>
          <input
            data-autofocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('projectName')}
            data-testid="project-name"
            className="h-9 rounded-md border border-border bg-background px-2 outline-none focus:ring-2 focus:ring-primary/40"
          />
        </label>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t('template')}</legend>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
            {TEMPLATES.map((tpl) => {
              const Icon = TEMPLATE_ICONS[tpl.id];
              const selected = tpl.id === template;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`template-${tpl.id}`}
                  onClick={() => setTemplate(tpl.id)}
                  className={cn(
                    'flex items-start gap-3 rounded-lg border p-3 text-left transition',
                    selected
                      ? 'border-primary bg-primary/8 ring-2 ring-primary/30'
                      : 'border-border hover:border-primary/40 hover:bg-muted',
                  )}
                >
                  <Icon
                    className={cn(
                      'mt-0.5 size-5 shrink-0',
                      selected ? 'text-primary' : 'text-muted-foreground',
                    )}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{tpl.name[locale]}</span>
                    <span className="block text-xs text-muted-foreground">
                      {tpl.description[locale]}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button type="submit" variant="primary" disabled={!valid} data-testid="create-project">
            {t('create')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
