import {
  ChevronRight,
  File,
  FileCode2,
  FileImage,
  Folder,
  FolderOpen,
  Library,
  MoreHorizontal,
  Star,
} from 'lucide-react';
import { useState } from 'react';
import { baseName, joinPath, parentDir, type FileNode } from 'capivatex-core';
import { useApp, useT } from '../../context';
import { cn } from '../../lib/cn';
import { acceptsDrag, TREE_MIME, useTree } from './context';
import { NameInput } from './NameInput';
import { isImageFile } from '../../lib/files';

function iconFor(name: string) {
  if (name.endsWith('.tex')) return FileCode2;
  if (name.endsWith('.bib')) return Library;
  if (isImageFile(name)) return FileImage;
  return File;
}

/** Linhas de criação inline (novo arquivo/pasta) dentro de `dir`. */
export function CreateRow({ dir, depth }: { dir: string; depth: number }) {
  const t = useT();
  const tree = useTree();
  const createFileIn = useApp((s) => s.createFileIn);
  const createDirIn = useApp((s) => s.createDirIn);
  const e = tree.editing;
  if (!e || e.kind === 'rename' || e.dir !== dir) return null;
  return (
    <NameInput
      depth={depth}
      placeholder={e.kind === 'file' ? t('newFileName') : t('newFolderName')}
      onCancel={() => tree.setEditing(null)}
      onSubmit={(name) => {
        tree.setEditing(null);
        void (e.kind === 'file' ? createFileIn(dir, name) : createDirIn(dir, name));
      }}
    />
  );
}

export function TreeNode({ node, depth }: { node: FileNode; depth: number }) {
  const t = useT();
  const tree = useTree();
  const [open, setOpen] = useState(true);
  const active = useApp((s) => s.activePath === node.path);
  const isMain = useApp((s) => s.mainFile === node.path);
  const dirty = useApp((s) => s.docs[node.path]?.dirty ?? false);
  const openFile = useApp((s) => s.openFile);
  const setMain = useApp((s) => s.setMainFile);
  const renamePath = useApp((s) => s.renamePath);
  const isDir = node.kind === 'dir';
  const renaming = tree.editing?.kind === 'rename' && tree.editing.path === node.path;

  if (renaming) {
    return (
      <NameInput
        depth={depth}
        initial={node.name}
        placeholder={t('rename')}
        onCancel={() => tree.setEditing(null)}
        onSubmit={(name) => {
          tree.setEditing(null);
          void renamePath(node.path, joinPath(parentDir(node.path), name));
        }}
      />
    );
  }

  const menu = (x: number, y: number) => tree.openMenu({ path: node.path, kind: node.kind, x, y });
  const dropTarget = isDir ? node.path : parentDir(node.path);
  const Icon = isDir ? (open ? FolderOpen : Folder) : iconFor(node.name);

  return (
    <li>
      <div
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(TREE_MIME, node.path);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragOver={(e) => {
          if (!acceptsDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();
          tree.setDragOver(dropTarget);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          tree.dropInto(dropTarget, e);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          menu(e.clientX, e.clientY);
        }}
        className={cn(
          'group flex h-7 items-center rounded pr-1 transition-colors hover:bg-muted',
          active && 'bg-accent font-medium hover:bg-accent',
          isDir && tree.dragOver === node.path && 'bg-primary/15 ring-1 ring-primary/50',
        )}
      >
        <button
          type="button"
          onClick={() => (isDir ? setOpen(!open) : void openFile(node.path))}
          onDoubleClick={() => !isDir && node.name.endsWith('.tex') && setMain(node.path)}
          onKeyDown={(e) => {
            if (e.key === 'F2') tree.setEditing({ kind: 'rename', path: node.path });
            if (e.key === 'Delete') tree.askDelete(node.path);
            if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
              const r = e.currentTarget.getBoundingClientRect();
              menu(r.left + 24, r.bottom);
            }
          }}
          style={{ paddingLeft: 8 + depth * 14 + (isDir ? 0 : 18) }}
          className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded"
          title={node.path}
          aria-expanded={isDir ? open : undefined}
          data-testid={`${isDir ? 'dir' : 'file'}-${node.path}`}
        >
          {isDir && (
            <ChevronRight
              className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-90')}
            />
          )}
          <Icon
            className={cn('size-4 shrink-0', isDir ? 'text-warning' : 'text-muted-foreground')}
          />
          <span className="truncate">{node.name}</span>
          {dirty && <span className="size-1.5 shrink-0 rounded-full bg-warning" />}
          {isMain && <Star className="ml-auto size-3.5 shrink-0 fill-primary text-primary" />}
        </button>
        <button
          type="button"
          aria-label={`${t('actions')}: ${baseName(node.path)}`}
          data-testid={`menu-${node.path}`}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            menu(r.left, r.bottom);
          }}
          className="ml-0.5 grid size-6 shrink-0 place-items-center rounded text-muted-foreground opacity-0 hover:bg-background hover:text-foreground focus:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
        >
          <MoreHorizontal className="size-4" />
        </button>
      </div>
      {isDir && open && (
        <ul>
          <CreateRow dir={node.path} depth={depth + 1} />
          {node.children?.map((c) => (
            <TreeNode key={c.path} node={c} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}
