import { Camera, FileArchive, FileText, FolderOpen, GitBranch, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ProjectSummary } from 'capivatex-core';
import { useApp, useT } from '../context';
import type { ProjectOverview } from '../lib/overview';
import { searchProjects } from '../lib/search';
import { getVisionKey, setVisionKey } from '../lib/visionKey';
import { Button } from './ui/button';
import { TrashConfirm, TrashSection } from './TrashSection';

/** Nome de projeto a partir do arquivo: "meu artigo (1).zip" → "meu artigo 1". */
export function projectNameFromZip(fileName: string): string {
  const base = fileName
    .replace(/\.(zip|docx|png|jpe?g|webp|pdf)$/i, '')
    .replace(/[^\p{L}\p{N} _.-]+/gu, ' ');
  return (
    base
      .replace(/\s+/g, ' ')
      .replace(/^[\s.]+/, '')
      .trim()
      .slice(0, 80) || 'Projeto importado'
  );
}

function ProjectCard({
  project,
  onOpen,
  onTrash,
}: {
  project: ProjectSummary;
  onOpen: () => void;
  onTrash: () => void;
}) {
  const t = useT();
  const kind = useApp((s) => s.platformKind);
  const locale = useApp((s) => s.settings.locale);
  const overview = useApp((s) => s.projectOverview);
  const [info, setInfo] = useState<ProjectOverview | null>(null);

  useEffect(() => {
    let cancelled = false;
    overview(project.root).then(
      (o) => !cancelled && setInfo(o),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [overview, project.root, project.modifiedMs]);

  return (
    <li data-testid="project-card" className="relative">
      <button
        onClick={onOpen}
        className="group flex w-full flex-col gap-2 rounded-lg border border-border bg-panel p-3 text-left transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
      >
        <span className="flex items-center gap-3">
          <FileText className="size-5 shrink-0 text-muted-foreground group-hover:text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{project.name}</span>
            {project.modifiedMs ? (
              <span className="block text-xs text-muted-foreground">
                {t('lastEdited')} {new Date(project.modifiedMs).toLocaleString(locale)}
              </span>
            ) : null}
          </span>
        </span>
        <span
          className="flex items-start gap-1.5 text-xs text-muted-foreground"
          title={kind === 'desktop' ? project.root : undefined}
        >
          <FolderOpen className="mt-0.5 size-3.5 shrink-0" />
          <span className="min-w-0 break-all">
            {t('location')}: {kind === 'desktop' ? project.root : t('inBrowser')}
          </span>
        </span>
        {info && (
          <span className="space-y-1.5 text-xs" data-testid="project-info">
            <span className="block text-muted-foreground">
              {info.files} {t('homeFilesCount')} · {info.dirs} {t('homeFoldersCount')}
              {info.mainFile ? ` · ${t('mainFileLabel')}: ${info.mainFile}` : ''}
            </span>
            <span className="flex flex-wrap gap-1">
              {info.rootFiles > 0 && (
                <span className="rounded bg-muted px-1.5 py-0.5">
                  / · {info.rootFiles} {t('rootFilesLabel')}
                </span>
              )}
              {info.folders.slice(0, 6).map((f) => (
                <span key={f.name} className="rounded bg-muted px-1.5 py-0.5">
                  {f.name}/ · {f.files}
                </span>
              ))}
              {info.folders.length > 6 && (
                <span className="rounded bg-muted px-1.5 py-0.5">+{info.folders.length - 6}</span>
              )}
            </span>
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={onTrash}
        title={t('trashProject')}
        aria-label={`${t('trashProject')}: ${project.name}`}
        data-testid="project-trash"
        className="absolute right-2 top-2 grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
      >
        <Trash2 className="size-4" />
      </button>
    </li>
  );
}

export function ProjectPicker({
  query = '',
  onNew,
  onRemote,
}: {
  query?: string;
  onNew: () => void;
  onRemote: () => void;
}) {
  const t = useT();
  const projects = useApp((s) => s.projects);
  const loadProjects = useApp((s) => s.loadProjects);
  const importZip = useApp((s) => s.importZip);
  const importDocx = useApp((s) => s.importDocx);
  const importPhoto = useApp((s) => s.importPhoto);
  const photo = useApp((s) => s.photo);
  const cloudVision = useApp((s) => s.settings.cloudVision);
  const updateSettings = useApp((s) => s.updateSettings);
  const [visionKey, setVisionKeyState] = useState(getVisionKey());
  const openProject = useApp((s) => s.openProject);
  const pickFolder = useApp((s) => s.pickProjectFolder);
  const zipInput = useRef<HTMLInputElement>(null);
  const docxInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const shown = searchProjects(query, projects);
  const trashProject = useApp((s) => s.trashProject);
  const [toTrash, setToTrash] = useState<ProjectSummary | null>(null);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const onZip = async (file: File | undefined) => {
    if (!file) return;
    await importZip(projectNameFromZip(file.name), new Uint8Array(await file.arrayBuffer()));
  };

  const onDocx = async (file: File | undefined) => {
    if (!file) return;
    await importDocx(projectNameFromZip(file.name), new Uint8Array(await file.arrayBuffer()));
  };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    await importPhoto(
      projectNameFromZip(file.name),
      new Uint8Array(await file.arrayBuffer()),
      file.type,
    );
  };

  return (
    <div data-testid="projects-page">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-medium">{t('projects')}</h2>
        <div className="flex flex-wrap gap-2">
          <input
            ref={zipInput}
            type="file"
            accept=".zip,application/zip"
            hidden
            data-testid="zip-input"
            onChange={(e) => {
              void onZip(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <input
            ref={docxInput}
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            hidden
            data-testid="docx-input"
            onChange={(e) => {
              void onDocx(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <input
            ref={photoInput}
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            hidden
            data-testid="photo-input"
            onChange={(e) => {
              void onPhoto(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button
            variant="outline"
            disabled={photo.busy}
            onClick={() => photoInput.current?.click()}
            title={t('importPhotoHint')}
            data-testid="import-photo"
          >
            <Camera />{' '}
            {photo.busy
              ? `${t('photoReading')} ${Math.round(photo.progress * 100)}%`
              : t('importPhoto')}
          </Button>
          <div className="flex w-full flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={cloudVision}
                data-testid="cloud-vision"
                onChange={(e) => updateSettings({ cloudVision: e.target.checked })}
              />
              {t('cloudVision')}
            </label>
            {cloudVision && (
              <>
                <input
                  type="password"
                  autoComplete="off"
                  value={visionKey}
                  placeholder={t('cloudVisionKey')}
                  data-testid="cloud-vision-key"
                  className="h-7 w-56 rounded border bg-background px-2 text-foreground"
                  onChange={(e) => {
                    setVisionKeyState(e.target.value);
                    setVisionKey(e.target.value);
                  }}
                />
                <span>{t('cloudVisionWarn')}</span>
              </>
            )}
          </div>
          <Button
            variant="outline"
            onClick={() => docxInput.current?.click()}
            title={t('importDocxHint')}
            data-testid="import-docx"
          >
            <FileText /> {t('importDocx')}
          </Button>
          <Button
            variant="outline"
            onClick={() => zipInput.current?.click()}
            title={t('importZipHint')}
          >
            <FileArchive /> {t('importZip')}
          </Button>
          <Button variant="outline" onClick={onRemote} data-testid="open-remote">
            <GitBranch /> {t('remoteOpen')}
          </Button>
          <Button variant="outline" onClick={() => void pickFolder()}>
            <FolderOpen /> {t('openFolder')}
          </Button>
          <Button variant="primary" onClick={onNew} data-testid="new-project">
            <Plus /> {t('newProject')}
          </Button>
        </div>
      </div>

      {projects.length === 0 || shown.length === 0 ? (
        <p
          className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground"
          data-testid={projects.length === 0 ? 'no-projects' : 'no-projects-found'}
        >
          {projects.length === 0 ? t('noProjects') : t('noProjectsFound')}
        </p>
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {shown.map((p) => (
            <ProjectCard
              key={p.root}
              project={p}
              onOpen={() => void openProject(p)}
              onTrash={() => setToTrash(p)}
            />
          ))}
        </ul>
      )}
      <TrashSection />
      <TrashConfirm
        name={toTrash?.name ?? null}
        onCancel={() => setToTrash(null)}
        onConfirm={() => {
          const p = toTrash;
          setToTrash(null);
          if (p) void trashProject(p.root);
        }}
      />
    </div>
  );
}
