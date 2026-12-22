import {
  ChevronLeft,
  Trash2,
  Cloud,
  Clock,
  Users,
  Code2,
  Columns2,
  FileText,
  History,
  Loader2,
  MoreVertical,
  Moon,
  BookOpen,
  Package,
  PenTool,
  Play,
  Sun,
  SunMoon,
} from 'lucide-react';
import { useState } from 'react';
import { useApp, useT } from '../context';
import { shortcutLabel } from '../lib/shortcut';
import type { ThemeMode, ViewMode } from '../store';
import { DriveDialog } from './DriveDialog';
import { ExportMenu } from './ExportMenu';
import { GitDialog } from './GitDialog';
import { CollabDialog } from './CollabDialog';
import { HistoryDialog } from './HistoryDialog';
import { ReviewDialog } from './ReviewDialog';
import { PackagesDialog } from './PackagesDialog';
import { TikzDialog } from '../tikz/TikzDialog';
import { TutorialsPage } from '../tutorials/TutorialsPage';
import { Dialog } from './ui/dialog';
import { TrashConfirm } from './TrashSection';
import { useTikzT } from '../tikz/strings';
import { Button } from './ui/button';
import { SiteMenu } from './SiteMenu';

const NEXT_THEME: Record<ThemeMode, ThemeMode> = { system: 'light', light: 'dark', dark: 'system' };
const VIEW_MODES: {
  id: ViewMode;
  icon: typeof Code2;
  label: 'viewCode' | 'viewSplit' | 'viewPdf';
}[] = [
  { id: 'code', icon: Code2, label: 'viewCode' },
  { id: 'split', icon: Columns2, label: 'viewSplit' },
  { id: 'pdf', icon: FileText, label: 'viewPdf' },
];
const THEME_ICON = { system: SunMoon, light: Sun, dark: Moon };

export function Toolbar() {
  const t = useT();
  const project = useApp((s) => s.project);
  const settings = useApp((s) => s.settings);
  const engines = useApp((s) => s.engines);
  const tex = useApp((s) => s.texInstallState);
  const texInstall = useApp((s) => s.texInstall);
  const status = useApp((s) => s.compileStatus);
  const activity = useApp((s) => s.compileActivity);
  const compile = useApp((s) => s.compile);
  const closeProject = useApp((s) => s.closeProject);
  const trashProject = useApp((s) => s.trashProject);
  const [trashAsk, setTrashAsk] = useState(false);
  const update = useApp((s) => s.updateSettings);
  const running = status === 'running';
  const [packagesOpen, setPackagesOpen] = useState(false);
  const [gitOpen, setGitOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [collabOpen, setCollabOpen] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);
  const [tikzOpen, setTikzOpen] = useState(false);
  const [tutorialsOpen, setTutorialsOpen] = useState(false);
  const tikzInsert = useApp((s) => s.tikzInsert);
  const tikzT = useTikzT();
  const [moreOpen, setMoreOpen] = useState(false);
  const ThemeIcon = THEME_ICON[settings.theme];

  return (
    <header className="relative flex h-12 shrink-0 items-center gap-2 border-b border-border bg-panel px-2">
      <Button
        size="icon"
        onClick={() => void closeProject()}
        title={t('back')}
        aria-label={t('back')}
      >
        <ChevronLeft />
      </Button>
      <span className="min-w-0 truncate font-semibold" title={project?.root}>
        {project?.name}
      </span>
      <Button
        size="icon"
        onClick={() => setTrashAsk(true)}
        title={t('trashProject')}
        aria-label={t('trashProject')}
        data-testid="trash-current"
      >
        <Trash2 />
      </Button>
      <TrashConfirm
        name={trashAsk ? (project?.name ?? '') : null}
        onCancel={() => setTrashAsk(false)}
        onConfirm={() => {
          setTrashAsk(false);
          if (project) void trashProject(project.root);
        }}
      />

      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        {running && activity && (
          <span
            className="hidden max-w-56 truncate text-xs text-muted-foreground md:inline"
            data-testid="compile-activity"
          >
            {t('downloading')}: {activity}
          </span>
        )}
        <div className="hidden items-center rounded-md border border-border sm:flex" role="group">
          {VIEW_MODES.map(({ id, icon: Icon, label }) => (
            <Button
              key={id}
              size="icon"
              variant={settings.viewMode === id ? 'subtle' : 'ghost'}
              onClick={() => update({ viewMode: id })}
              title={t(label)}
              aria-label={t(label)}
              aria-pressed={settings.viewMode === id}
              data-testid={`view-${id}`}
            >
              <Icon />
            </Button>
          ))}
        </div>
        <label className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
          <input
            type="checkbox"
            checked={settings.autoCompile}
            onChange={(e) => update({ autoCompile: e.target.checked })}
            className="accent-[var(--primary)]"
          />
          {t('autoCompile')}
        </label>
        <select
          aria-label={t('engine')}
          value={settings.engine}
          onChange={(e) => update({ engine: e.target.value as typeof settings.engine })}
          className="h-8 w-24 rounded-md border border-border bg-background px-2 text-xs sm:w-auto"
          data-testid="engine-select"
        >
          {engines.map((e) => (
            <option key={e.id} value={e.id} disabled={!e.available}>
              {e.label}
              {e.source === 'bundled'
                ? ` (${t('bundled')})`
                : e.distribution
                  ? ` (${e.distribution})`
                  : ''}
              {!e.available ? ` — ${t('notAvailable')}` : ''}
            </option>
          ))}
        </select>
        {tex.supported &&
          !tex.installed &&
          engines.some((e) => e.id === 'lualatex' && !e.available) && (
            <Button
              size="sm"
              variant="subtle"
              disabled={tex.busy}
              onClick={() => void texInstall()}
              title={`${t('texInstallHint')} (~${tex.sizeMb} MB)`}
              data-testid="tex-install"
            >
              {tex.busy && <Loader2 className="animate-spin" />}
              <span className="hidden lg:inline">
                {tex.busy
                  ? texStage(t, tex.progress)
                  : `${t('texInstallButton')} (~${tex.sizeMb} MB)`}
              </span>
            </Button>
          )}
        <Button
          variant="primary"
          onClick={() => void compile()}
          disabled={running}
          data-testid="compile"
          title={shortcutLabel('Ctrl+Enter')}
        >
          {running ? <Loader2 className="animate-spin" /> : <Play />}
          <span className="hidden sm:inline">{running ? t('compiling') : t('recompile')}</span>
        </Button>
        <ExportMenu />
        <div
          className={
            moreOpen
              ? 'absolute right-2 top-12 z-30 flex flex-col gap-1 rounded-md border border-border bg-panel p-1 shadow-lg sm:static sm:flex-row sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none'
              : 'hidden items-center gap-1 sm:flex sm:gap-2'
          }
          onClick={() => setMoreOpen(false)}
          data-testid="toolbar-more"
        >
          <Button
            size="icon"
            onClick={() => setDriveOpen(true)}
            title={t('drive')}
            aria-label={t('drive')}
            data-testid="open-drive"
          >
            <Cloud />
          </Button>
          <Button
            size="icon"
            onClick={() => setGitOpen(true)}
            title={t('git')}
            aria-label={t('git')}
            data-testid="open-git"
          >
            <History />
          </Button>
          <Button
            size="icon"
            onClick={() => setCollabOpen(true)}
            title={t('collab')}
            aria-label={t('collab')}
            data-testid="open-collab"
          >
            <Users />
          </Button>
          <Button
            size="icon"
            onClick={() => setHistoryOpen(true)}
            title={t('history')}
            aria-label={t('history')}
            data-testid="open-history"
          >
            <Clock />
          </Button>
          <Button
            size="icon"
            onClick={() => setTutorialsOpen(true)}
            title={t('tutorials')}
            aria-label={t('tutorials')}
            data-testid="open-tutorials"
          >
            <BookOpen />
          </Button>
          <Button
            size="icon"
            onClick={() => setTikzOpen(true)}
            title={tikzT.open}
            aria-label={tikzT.open}
            data-testid="open-tikz"
          >
            <PenTool />
          </Button>
          <Button
            size="icon"
            onClick={() => setPackagesOpen(true)}
            title={t('packages')}
            aria-label={t('packages')}
            data-testid="open-packages"
          >
            <Package />
          </Button>
          <Button
            size="icon"
            onClick={() => update({ theme: NEXT_THEME[settings.theme] })}
            title={`${t('theme')}: ${settings.theme}`}
            aria-label={t('theme')}
          >
            <ThemeIcon />
          </Button>
          <SiteMenu />
          <Button
            size="sm"

            onClick={() => update({ locale: settings.locale === 'pt-BR' ? 'en' : 'pt-BR' })}
          >
            {settings.locale === 'pt-BR' ? 'PT' : 'EN'}
          </Button>
        </div>
        <Button
          size="icon"
          className="sm:hidden"
          onClick={() => setMoreOpen((o) => !o)}
          aria-label={t('more')}
          aria-expanded={moreOpen}
          data-testid="toolbar-more-toggle"
        >
          <MoreVertical />
        </Button>
      </div>
      {running && (
        <div className="absolute inset-x-0 top-12 h-0.5 overflow-hidden bg-primary/20">
          <div className="h-full w-1/3 animate-[tf-indeterminate_1.2s_ease-in-out_infinite] bg-primary" />
        </div>
      )}
      <DriveDialog open={driveOpen} onClose={() => setDriveOpen(false)} />
      <GitDialog open={gitOpen} onClose={() => setGitOpen(false)} />
      <HistoryDialog open={historyOpen} onClose={() => setHistoryOpen(false)} />
      <ReviewDialog />
      <TikzDialog open={tikzOpen} onClose={() => setTikzOpen(false)} />
      <Dialog
        open={tutorialsOpen}
        onClose={() => setTutorialsOpen(false)}
        title={t('tutorials')}
        className="w-[min(96vw,60rem)]"
        testId="tutorials-dialog"
      >
        <TutorialsPage
          onInsert={(code, preamble) => {
            tikzInsert(code, preamble);
            setTutorialsOpen(false);
          }}
        />
      </Dialog>
      <CollabDialog open={collabOpen} onClose={() => setCollabOpen(false)} />
      <PackagesDialog open={packagesOpen} onClose={() => setPackagesOpen(false)} />
    </header>
  );
}

function texStage(
  t: ReturnType<typeof useT>,
  progress: { stage: string; percent: number | null } | null,
): string {
  if (!progress) return t('texStagePackages');
  if (progress.stage === 'extract') return t('texStageExtract');
  if (progress.stage === 'packages') return t('texStagePackages');
  return `${t('texStageDownload')} ${progress.percent ?? 0}%`;
}
