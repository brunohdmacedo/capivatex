import { CATEGORIES, searchTemplates, TEMPLATES, type TemplateId } from 'capivatex-templates';
import { useApp, useT } from '../context';
import { TEMPLATE_ICONS } from '../lib/templateIcons';

/** Modelos agrupados por categoria (revistas, universidade…); a busca filtra todos. */
export function TemplateGallery({
  query,
  onPick,
}: {
  query: string;
  onPick: (id: TemplateId) => void;
}) {
  const t = useT();
  const locale = useApp((s) => s.settings.locale);
  const found = searchTemplates(query, locale, TEMPLATES);

  return (
    <section data-testid="templates-section" aria-labelledby="templates-title">
      <h2 id="templates-title" className="mb-3 text-lg font-medium">
        {t('templates')}
      </h2>
      {found.length === 0 && (
        <p
          className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground"
          data-testid="templates-empty"
        >
          {t('noTemplatesFound')}
        </p>
      )}
      <div className="space-y-5">
        {CATEGORIES.map((category) => {
          const items = found.filter((x) => x.category === category.id);
          if (items.length === 0) return null;
          return (
            <div key={category.id} data-testid={`template-group-${category.id}`}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {category.label[locale]}
              </h3>
              <ul className="grid gap-2 sm:grid-cols-2">
                {items.map((tpl) => {
                  const Icon = TEMPLATE_ICONS[tpl.id];
                  return (
                    <li key={tpl.id}>
                      <button
                        type="button"
                        onClick={() => onPick(tpl.id)}
                        data-testid={`gallery-${tpl.id}`}
                        className="flex h-full w-full items-start gap-3 rounded-lg border border-border bg-panel p-3 text-left transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
                      >
                        <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium">{tpl.name[locale]}</span>
                          <span className="block text-xs text-muted-foreground">
                            {tpl.description[locale]}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
