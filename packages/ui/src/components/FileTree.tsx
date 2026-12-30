import {
  FilePlus2,
  FolderPlus,
  Pencil,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { baseName, isWithin, joinPath } from 'capivatex-core';
import { MAX_UPLOAD_BYTES, type UploadItem } from '../fileActions';
import { useApp, useT } from '../context';
import { cn } from '../lib/cn';
import {
  acceptsDrag,
  TREE_MIME,
  TreeCtx,
  type Editing,
  type MenuTarget,
  type TreeContext,
} from './fileTree/context';
import { CreateRow, TreeNode } from './fileTree/TreeNode';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

/** Lê os arquivos soltos/escolhidos; pastas (que não podem ser lidas) e arquivos grandes
 * demais viram `data: null` e são relatados pelo `uploadFiles`. */
export async function readFiles(list: FileList | File[]): Promise<UploadItem[]> {
  return Promise.all(
    [...list].map(async (f) => {
      if (f.size > MAX_UPLOAD_BYTES) return { name: f.name, data: null };
      try {
        return { name: f.name, data: new Uint8Array(await f.arrayBuffer()) };
      } catch {
        return { name: f.name, data: null };
      }
    }),
  );
}

export function FileTree() {
  const t = useT();
  const tree = useApp((s) => s.tree);
  const reloadFromDisk = useApp((s) => s.reloadFromDisk);
  const refreshProjectIndex = useApp((s) => s.refreshProjectIndex);
  const refreshAll = async (): Promise<void> => {
    await reloadFromDisk();
    await refreshProjectIndex();
  };
  const renamePath = useApp((s) => s.renamePath);
  const deletePath = useApp((s) => s.deletePath);
  const uploadFiles = useApp((s) => s.uploadFiles);
  const setMain = useApp((s) => s.setMainFile);
  const [editing, setEditing] = useState<Editing>(null);
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [toDelete, setToDelete] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const upload = useRef<HTMLInputElement>(null);
  const uploadDir = useRef('');

  const startUpload = (dir: string) => {
    uploadDir.current = dir;
    upload.current?.click();
  };

  const ctx = useMemo<TreeContext>(
    () => ({
      editing,
      setEditing,
      openMenu: setMenu,
      askDelete: setToDelete,
      dragOver,
      setDragOver,
      dropInto(dir, e) {
        setDragOver(null);
        const from = e.dataTransfer.getData(TREE_MIME);
        if (from) {
          const to = joinPath(dir, baseName(from));
          if (to !== from && !isWithin(dir, from)) void renamePath(from, to);
          return;
        }
        if (e.dataTransfer.files.length > 0) {
          void readFiles(e.dataTransfer.files).then((items) => uploadFiles(dir, items));
        }
      },
    }),
    [editing, dragOver, renamePath, uploadFiles],
  );

  // Fecha o menu com clique fora, Esc, rolagem ou redimensionamento.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  const items: Array<{
    icon: LucideIcon;
    label: string;
    run: () => void;
    testId: string;
    danger?: boolean;
  }> = [];
  if (menu) {
    const { path, kind } = menu;
    if (kind === 'dir') {
      items.push(
        {
          icon: FilePlus2,
          label: t('newFile'),
          testId: 'menu-new-file',
          run: () => setEditing({ kind: 'file', dir: path }),
        },
        {
          icon: FolderPlus,
          label: t('newFolder'),
          testId: 'menu-new-folder',
          run: () => setEditing({ kind: 'dir', dir: path }),
        },
        { icon: Upload, label: t('upload'), testId: 'menu-upload', run: () => startUpload(path) },
      );
    } else if (path.endsWith('.tex')) {
      items.push({
        icon: Star,
        label: t('setMain'),
        testId: 'menu-set-main',
        run: () => setMain(path),
      });
    }
    items.push(
      {
        icon: Pencil,
        label: t('rename'),
        testId: 'menu-rename',
        run: () => setEditing({ kind: 'rename', path }),
      },
      {
        icon: Trash2,
        label: t('delete'),
        testId: 'menu-delete',
        run: () => setToDelete(path),
        danger: true,
      },
    );
  }

  return (
    <TreeCtx.Provider value={ctx}>
      <nav className="flex h-full flex-col bg-panel" aria-label={t('files')}>
        <div className="flex h-9 items-center gap-0.5 border-b border-border pl-3 pr-1">
          <span className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('files')}
          </span>
          <Button
            size="icon-sm"
            title={t('newFile')}
            aria-label={t('newFile')}
            data-testid="tree-new-file"
            onClick={() => setEditing({ kind: 'file', dir: '' })}
          >
            <FilePlus2 />
          </Button>
          <Button
            size="icon-sm"
            title={t('newFolder')}
            aria-label={t('newFolder')}
            data-testid="tree-new-folder"
            onClick={() => setEditing({ kind: 'dir', dir: '' })}
          >
            <FolderPlus />
          </Button>
          <Button
            size="icon-sm"
            title={t('upload')}
            aria-label={t('upload')}
            data-testid="tree-upload"
            onClick={() => startUpload('')}
          >
            <Upload />
          </Button>
          <Button
            size="icon-sm"
            title={t('refresh')}
            aria-label={t('refresh')}
            onClick={() => void refreshAll()}
          >
            <RefreshCw />
          </Button>
        </div>
        <ul
          className={cn(
            'flex-1 overflow-auto p-1',
            dragOver === '' &&
              'bg-primary/5 outline-2 -outline-offset-2 outline-dashed outline-primary/50',
          )}
          data-testid="tree-root"
          onDragOver={(e) => {
            if (!acceptsDrag(e)) return;
            e.preventDefault();
            setDragOver('');
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            ctx.dropInto('', e);
          }}
        >
          <CreateRow dir="" depth={0} />
          {tree.map((n) => (
            <TreeNode key={n.path} node={n} depth={0} />
          ))}
          {tree.length === 0 && !editing && (
            <li className="p-4 text-center text-xs text-muted-foreground">{t('dropHint')}</li>
          )}
        </ul>
      </nav>

      <input
        ref={upload}
        type="file"
        multiple
        hidden
        data-testid="upload-input"
        onChange={(e) => {
          const files = e.target.files;
          if (files?.length)
            void readFiles(files).then((list) => uploadFiles(uploadDir.current, list));
          e.target.value = '';
        }}
      />

      {menu && (
        <ul
          role="menu"
          className="fixed z-50 min-w-44 animate-fade-in rounded-lg border border-border bg-panel p-1 text-sm shadow-xl"
          style={{
            left: Math.min(menu.x, window.innerWidth - 190),
            top: Math.min(menu.y, window.innerHeight - 200),
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {items.map(({ icon: Icon, label, run, testId, danger }) => (
            <li key={testId} role="none">
              <button
                role="menuitem"
                type="button"
                autoFocus={testId === items[0].testId}
                data-testid={testId}
                onClick={() => {
                  setMenu(null);
                  run();
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted focus:bg-muted focus:outline-none',
                  danger && 'text-danger',
                )}
              >
                <Icon className="size-4" />
                {label}
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title={t('delete')}
        className="w-[min(92vw,26rem)]"
      >
        <p className="text-sm">
          {t('confirmDelete')} <strong className="break-all font-mono">{toDelete}</strong>?
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{t('deleteToTrash')}</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setToDelete(null)}>{t('cancel')}</Button>
          <Button
            variant="primary"
            className="bg-danger"
            data-testid="confirm-delete"
            onClick={() => {
              if (toDelete) void deletePath(toDelete);
              setToDelete(null);
            }}
          >
            <Trash2 /> {t('delete')}
          </Button>
        </div>
      </Dialog>
    </TreeCtx.Provider>
  );
}
