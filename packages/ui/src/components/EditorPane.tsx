import {
  CloudCheck,
  CloudAlert,
  Crosshair,
  Loader2,
  MessageSquare,
  PencilLine,
  SpellCheck,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { insertionPoint, locateItem, missingPreamble } from 'capivatex-core';
import { LatexEditor, type LatexEditorHandle } from 'capivatex-editor';
import { useApp, useT } from '../context';
import { isImageFile, isTextFile } from '../lib/files';
import { ImageViewer } from './ImageViewer';
import { shortcutLabel } from '../lib/shortcut';
import { collabBinding } from '../collabActions';
import { useEditorDrop } from '../editorDrop';
import { FormatBar } from './FormatBar';

const AUTOSAVE_DELAY_MS = 1200;
const INDEX_DELAY_MS = 600;

type Props = { dark: boolean };

export function EditorPane({ dark }: Props) {
  const t = useT();
  const editor = useRef<LatexEditorHandle>(null);
  const activePath = useApp((s) => s.activePath);
  const doc = useApp((s) => (s.activePath ? s.docs[s.activePath] : undefined));
  const docsEpoch = useApp((s) => s.docsEpoch);
  const fontSize = useApp((s) => s.settings.fontSize);
  const spellLang = useApp((s) => s.settings.spellLang);
  const updateSettings = useApp((s) => s.updateSettings);
  const autoCompile = useApp((s) => s.settings.autoCompile);
  const jump = useApp((s) => s.jump);
  const editActive = useApp((s) => s.editActive);
  const saveAll = useApp((s) => s.saveAll);
  const compile = useApp((s) => s.compile);
  const projectRoot = useApp((s) => s.project?.root);
  const syncToPdf = useApp((s) => s.syncToPdf);
  const refreshProjectIndex = useApp((s) => s.refreshProjectIndex);
  const overleaf = useApp((s) => s.overleafLive);
  const overleafLiveStart = useApp((s) => s.overleafLiveStart);
  const overleafSyncNow = useApp((s) => s.overleafSyncNow);
  // Projetos do Overleaf sincronizam sozinhos enquanto estão abertos.
  useEffect(
    () => (projectRoot ? overleafLiveStart() : undefined),
    [projectRoot, overleafLiveStart],
  );
  const onDropContent = useEditorDrop(editor);
  const tikzInsert = useApp((s) => s.tikz.insert);
  const tikzInsertDone = useApp((s) => s.tikzInsertDone);
  // Figura TikZ pedida pelo painel de desenho: entra no cursor e o preâmbulo, se faltar.
  useEffect(() => {
    const handle = editor.current;
    if (!tikzInsert || !handle) return;
    const before = handle.text();
    handle.insertAt(insertionPoint(before, handle.selection().from), `\n${tikzInsert.text}\n`);
    const doc = handle.text();
    const missing = missingPreamble(doc, tikzInsert.preamble);
    const at = doc.indexOf('\\begin{document}');
    if (missing.length && at >= 0) handle.insertAt(at, `${missing.join('\n')}\n`);
    tikzInsertDone();
  }, [tikzInsert, tikzInsertDone]);
  const projectIndex = useApp((s) => s.projectIndex);
  const indexRef = useRef(projectIndex);
  indexRef.current = projectIndex;
  const tree = useApp((s) => s.tree);
  // Reindexa (rótulos, \\cite, arquivos) quando a árvore muda e logo depois de salvar.
  useEffect(() => {
    const id = setTimeout(() => void refreshProjectIndex(), INDEX_DELAY_MS);
    return () => clearTimeout(id);
  }, [tree, doc?.dirty, projectRoot, refreshProjectIndex]);
  const canSync = useApp((s) => s.synctex !== null);
  const collabPaths = useApp((s) => s.collab.paths);
  const reviewItems = useApp((s) => s.review.items);
  const reviewLoad = useApp((s) => s.reviewLoad);
  const reviewBegin = useApp((s) => s.reviewBegin);
  const reviewSetOpen = useApp((s) => s.reviewSetOpen);
  // `collabPaths` muda quando o arquivo passa a existir no grupo: aí o editor é refeito já ligado a ele.
  const binding = collabPaths.length >= 0 ? collabBinding(activePath) : null;
  const openCount = reviewItems.filter((i) => i.status === 'open').length;

  useEffect(() => {
    void reviewLoad();
  }, [projectRoot, reviewLoad]);

  // Destaca no editor os comentários/sugestões abertos deste arquivo.
  const text = doc?.content;
  useEffect(() => {
    if (text === undefined || !activePath) return;
    editor.current?.setMarks(
      'review',
      reviewItems
        .filter((i) => i.path === activePath && i.status === 'open')
        .flatMap((i) => {
          const at = locateItem(text, i);
          return at
            ? [{ ...at, className: `cm-review-${i.kind}`, title: i.text || i.replacement }]
            : [];
        }),
    );
  }, [reviewItems, text, activePath, docsEpoch]);

  // Salvamento automático com debounce; compila em seguida se habilitado.
  const dirty = doc?.dirty ?? false;
  const content = doc?.content;
  useEffect(() => {
    if (!dirty) return;
    const id = setTimeout(() => {
      void (autoCompile ? compile() : saveAll());
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(id);
  }, [dirty, content, autoCompile, compile, saveAll]);

  // Cada salto (nonce) é aplicado uma única vez, mesmo ao voltar para o arquivo depois.
  const handledJump = useRef(0);
  useEffect(() => {
    if (!jump || jump.path !== activePath || jump.nonce === handledJump.current) return;
    handledJump.current = jump.nonce;
    editor.current?.goToLine(jump.line);
  }, [jump, activePath]);

  if (!activePath) {
    return <Empty text={t('selectFile')} />;
  }
  if (!isTextFile(activePath)) {
    if (isImageFile(activePath)) return <ImageViewer key={activePath} path={activePath} />;
    return <Empty text={t('binaryFile')} />;
  }
  if (!doc) return null;

  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3 text-xs">
        <span className="font-mono">{activePath}</span>
        <span className={dirty ? 'text-warning' : 'text-muted-foreground'} data-testid="save-state">
          {dirty ? `● ${t('unsaved')}` : t('saved')}
        </span>
        {overleaf.status !== 'off' && (
          <button
            type="button"
            className={`ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-accent ${overleaf.status === 'error' ? 'text-warning' : 'text-primary'}`}
            title={
              overleaf.status === 'error'
                ? `${t('overleafError')}: ${overleaf.message ?? ''}`
                : overleaf.status === 'syncing'
                  ? t('overleafSyncing')
                  : t('overleafSynced')
            }
            data-testid="overleaf-live"
            onClick={() => void overleafSyncNow()}
          >
            {overleaf.status === 'syncing' ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : overleaf.status === 'error' ? (
              <CloudAlert className="size-3.5" />
            ) : (
              <CloudCheck className="size-3.5" />
            )}
            {t('overleafLive')}
          </button>
        )}
        <button
          type="button"
          className={`${overleaf.status === 'off' ? 'ml-auto ' : ''}inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground`}
          title={t('reviewCommentAction')}
          data-testid="review-comment"
          onClick={() =>
            reviewBegin('comment', editor.current?.selection() ?? { from: 0, to: 0, text: '' })
          }
        >
          <MessageSquare className="size-3.5" />
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title={t('reviewSuggest')}
          data-testid="review-suggest"
          onClick={() =>
            reviewBegin('suggestion', editor.current?.selection() ?? { from: 0, to: 0, text: '' })
          }
        >
          <PencilLine className="size-3.5" />
        </button>
        <button
          type="button"
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-accent hover:text-foreground ${spellLang === 'off' ? 'text-muted-foreground' : 'text-primary'}`}
          title={`${t('spell')}: ${spellLang === 'off' ? t('spellOff') : spellLang}`}
          data-testid="spell-toggle"
          onClick={() =>
            updateSettings({
              spellLang: spellLang === 'off' ? 'pt-BR' : spellLang === 'pt-BR' ? 'en-US' : 'off',
            })
          }
        >
          <SpellCheck className="size-3.5" />
          {spellLang === 'off' ? '' : spellLang.slice(0, 2).toUpperCase()}
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          onClick={() => reviewSetOpen(true)}
          data-testid="review-open"
        >
          {t('review')}
          {openCount > 0 ? ` (${openCount})` : ''}
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
          disabled={!canSync}
          title={shortcutLabel(t('syncToPdf'))}
          aria-label={t('syncToPdf')}
          data-testid="sync-to-pdf"
          onClick={() => syncToPdf(editor.current?.cursorLine() ?? 1)}
        >
          <Crosshair className="size-3.5" />
          PDF
        </button>
      </div>
      <FormatBar editor={editor} />
      <div className="min-h-0 flex-1" data-testid="code-editor">
        <LatexEditor
          ref={editor}
          docKey={`${projectRoot}:${activePath}:${docsEpoch}:${binding ? 'c' : 'l'}`}
          initialValue={binding ? binding.ytext.toString() : doc.content}
          collab={binding}
          getProjectIndex={() => indexRef.current}
          onDropContent={onDropContent}
          dark={dark}
          fontSize={fontSize}
          spellLang={spellLang === 'off' ? null : spellLang}
          onChange={editActive}
          onSave={() => void (autoCompile ? compile() : saveAll())}
          onCompile={() => void compile()}
          onSyncToPdf={syncToPdf}
        />
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="grid h-full place-items-center bg-panel text-sm text-muted-foreground">
      {text}
    </div>
  );
}
