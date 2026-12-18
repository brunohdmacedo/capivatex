import { BookOpen, ChevronLeft, ChevronRight, Copy, FileInput, CirclePlay } from 'lucide-react';
import { useRef, useState } from 'react';
import { useApp } from '../context';
import { cn } from '../lib/cn';
import { CHANNEL_URL, LESSONS, VIDEOS, thumbUrl, watchUrl, type Video } from './data';

const TEXT = {
  'pt-BR': {
    learn: 'Aprender LaTeX',
    videos: 'Vídeos',
    intro: 'Um guia rápido, com exemplos prontos para copiar ou inserir no seu documento.',
    copy: 'Copiar',
    copied: 'Copiado!',
    insert: 'Inserir no documento',
    channel: 'Ver o canal no YouTube',
    channelHelp:
      'Vídeos do canal @brunohdmacedo. Ao tocar em um vídeo ele abre no YouTube, no navegador; as miniaturas só são baixadas quando você abre esta aba.',
    prev: 'Anterior',
    next: 'Próximos',
    watch: 'Assistir no YouTube',
  },
  en: {
    learn: 'Learn LaTeX',
    videos: 'Videos',
    intro: 'A quick guide with ready examples to copy or insert into your document.',
    copy: 'Copy',
    copied: 'Copied!',
    insert: 'Insert into document',
    channel: 'Open the YouTube channel',
    channelHelp:
      'Videos from the @brunohdmacedo channel. Tapping a video opens it on YouTube in your browser; thumbnails are only downloaded when you open this tab.',
    prev: 'Previous',
    next: 'Next',
    watch: 'Watch on YouTube',
  },
} as const;

type Text = { [K in keyof (typeof TEXT)['en']]: string };

function Carousel({
  videos,
  open,
  t,
}: {
  videos: readonly Video[];
  open: (u: string) => void;
  t: Text;
}) {
  const track = useRef<HTMLUListElement>(null);
  const scroll = (dir: 1 | -1): void => {
    const el = track.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' });
  };
  return (
    <div className="relative" data-testid="video-carousel">
      <button
        type="button"
        aria-label={t.prev}
        onClick={() => scroll(-1)}
        className="absolute -left-3 top-1/3 z-10 grid size-9 place-items-center rounded-full border border-border bg-panel shadow hover:bg-muted"
      >
        <ChevronLeft className="size-5" />
      </button>
      <ul
        ref={track}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-3"
        aria-label={t.videos}
      >
        {videos.map((v) => (
          <li key={v.id} className="w-64 shrink-0 snap-start">
            <button
              type="button"
              onClick={() => open(watchUrl(v.id))}
              title={t.watch}
              data-testid="video-card"
              className="group block w-full text-left"
            >
              <span className="relative block aspect-video overflow-hidden rounded-lg bg-muted">
                <img
                  src={thumbUrl(v.id)}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="size-full object-cover transition-transform group-hover:scale-105"
                  onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
                />
                <CirclePlay className="absolute left-1/2 top-1/2 size-10 -translate-x-1/2 -translate-y-1/2 text-white/90 drop-shadow" />
              </span>
              <span className="mt-1.5 line-clamp-2 text-sm font-medium">{v.title}</span>
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        aria-label={t.next}
        onClick={() => scroll(1)}
        className="absolute -right-3 top-1/3 z-10 grid size-9 place-items-center rounded-full border border-border bg-panel shadow hover:bg-muted"
      >
        <ChevronRight className="size-5" />
      </button>
    </div>
  );
}

/** Guia de LaTeX com exemplos + carrossel de vídeos do canal. `onInsert` só existe dentro de um projeto. */
export function TutorialsPage({
  onInsert,
}: {
  onInsert?: (code: string, preamble: string[]) => void;
}) {
  const locale = useApp((s) => s.settings.locale);
  const open = useApp((s) => s.openExternal);
  const lang = locale === 'en' ? 'en' : 'pt-BR';
  const t: Text = TEXT[lang];
  const [tab, setTab] = useState<'learn' | 'videos'>('learn');
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (id: string, code: string): Promise<void> => {
    await navigator.clipboard.writeText(code);
    setCopied(id);
    setTimeout(() => setCopied((c) => (c === id ? null : c)), 1800);
  };

  return (
    <div className="space-y-4" data-testid="tutorials">
      <div className="flex flex-wrap items-center gap-2">
        {(['learn', 'videos'] as const).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
            data-testid={`tutorials-tab-${id}`}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm',
              tab === id ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60',
            )}
          >
            {id === 'learn' ? <BookOpen className="size-4" /> : <CirclePlay className="size-4" />}{' '}
            {t[id]}
          </button>
        ))}
        <button
          type="button"
          onClick={() => void open(CHANNEL_URL)}
          className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm hover:bg-muted"
        >
          <CirclePlay className="size-4" /> {t.channel}
        </button>
      </div>

      {tab === 'learn' ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{t.intro}</p>
          {LESSONS.map((l) => {
            const copy_ = lang === 'en' ? l.en : l.pt;
            return (
              <article
                key={l.id}
                className="rounded-lg border border-border p-3"
                data-testid="lesson"
              >
                <h3 className="font-semibold">{copy_.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{copy_.text}</p>
                <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-2 font-mono text-xs">
                  {l.snippet}
                </pre>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void copy(l.id, l.snippet)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs hover:bg-muted"
                  >
                    <Copy className="size-3.5" /> {copied === l.id ? t.copied : t.copy}
                  </button>
                  {onInsert && (
                    <button
                      type="button"
                      onClick={() => onInsert(l.snippet, l.preamble ?? [])}
                      data-testid="lesson-insert"
                      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs text-primary-foreground hover:brightness-110"
                    >
                      <FileInput className="size-3.5" /> {t.insert}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3 px-3">
          <p className="text-sm text-muted-foreground">{t.channelHelp}</p>
          <Carousel videos={VIDEOS} open={(u) => void open(u)} t={t} />
        </div>
      )}
    </div>
  );
}
