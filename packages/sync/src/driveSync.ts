import { absolutePath, type ProjectFs } from 'capivatex-core';
import { DriveClient, DriveError, FOLDER_MIME, type DriveFile } from './driveClient';

export interface DriveFileState {
  /** SHA-256 do conteúdo local na última sincronização. */
  localHash: string;
  remoteId: string;
  /** MD5 informado pelo Drive na última sincronização. */
  remoteMd5: string;
}

/** O que precisa ficar guardado entre sincronizações (quem chama persiste). */
export interface DriveSyncState {
  folderId: string;
  files: Record<string, DriveFileState>;
}

export interface DriveSyncReport {
  uploaded: string[];
  downloaded: string[];
  deletedLocal: string[];
  deletedRemote: string[];
  /** Cópias criadas por edição nos dois lados; nada se perde. */
  conflicts: string[];
  /** Caminhos que falharam (o resto da sincronização continua; tentam de novo na próxima). */
  errors: string[];
}

export const emptyReport = (): DriveSyncReport => ({
  uploaded: [],
  downloaded: [],
  deletedLocal: [],
  deletedRemote: [],
  conflicts: [],
  errors: [],
});

export async function sha256(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** "cap/a.tex" → "cap/a (conflito Drive).tex", com sufixo numérico se já existir. */
export function conflictName(path: string, taken: ReadonlySet<string>): string {
  const slash = path.lastIndexOf('/') + 1;
  const dot = path.lastIndexOf('.');
  const hasExt = dot > slash;
  const stem = hasExt ? path.slice(0, dot) : path;
  const ext = hasExt ? path.slice(dot) : '';
  let candidate = `${stem} (conflito Drive)${ext}`;
  for (let n = 2; taken.has(candidate); n++) candidate = `${stem} (conflito Drive ${n})${ext}`;
  return candidate;
}

const filePaths = (nodes: Awaited<ReturnType<ProjectFs['listTree']>>): string[] =>
  nodes.flatMap((n) => (n.kind === 'dir' ? filePaths(n.children ?? []) : [n.path]));

interface Remote {
  id: string;
  md5: string;
}

/** Lista recursivamente a pasta do projeto: caminho → arquivo; e o id de cada pasta. */
async function listRemote(
  drive: DriveClient,
  folderId: string,
): Promise<{ files: Map<string, Remote>; folders: Map<string, string>; foreign: Set<string> }> {
  const files = new Map<string, Remote>();
  /** Itens que não sabemos sincronizar (Docs/Sheets nativos, nomes repetidos): nunca mexemos neles. */
  const foreign = new Set<string>();
  const folders = new Map<string, string>([['', folderId]]);
  const queue: [string, string][] = [['', folderId]];
  while (queue.length > 0) {
    const [prefix, id] = queue.shift()!;
    for (const item of await drive.list(id)) {
      // Nomes com "/" não existem no sistema de arquivos local: ignora.
      if (item.name.includes('/') || item.name === '.' || item.name === '..') continue;
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.mimeType === FOLDER_MIME) {
        folders.set(path, item.id);
        queue.push([path, item.id]);
      } else if (item.md5Checksum && !files.has(path) && !foreign.has(path)) {
        files.set(path, { id: item.id, md5: item.md5Checksum });
      } else {
        foreign.add(path);
        files.delete(path);
      }
    }
  }
  return { files, folders, foreign };
}

/**
 * Sincronização bidirecional entre o projeto e uma pasta do Drive.
 * - só um lado mudou → propaga (inclusive exclusões);
 * - os dois mudaram → a versão local fica no nome original e a do Drive vira uma cópia
 *   "(conflito Drive)"; ambas sobem. Edição vence exclusão.
 */
export async function syncWithDrive(options: {
  drive: DriveClient;
  fs: ProjectFs;
  root: string;
  projectName: string;
  state: DriveSyncState | null;
  /** Chamado a cada passo concluído: quem chama grava, e uma falha no meio não perde o progresso. */
  onProgress?: (state: DriveSyncState) => void;
}): Promise<{ state: DriveSyncState; report: DriveSyncReport }> {
  const { drive, fs, root } = options;
  const report = emptyReport();

  let folderId = options.state?.folderId;
  if (!folderId || !(await drive.exists(folderId))) {
    folderId = (await drive.createFolder(options.projectName)).id;
    // Pasta nova (ou apagada no Drive): recomeça sem histórico.
    options = { ...options, state: null };
  }
  const previous = options.state?.files ?? {};
  options.onProgress?.({ folderId, files: previous });

  const remote = await listRemote(drive, folderId);
  const localPaths = new Set(filePaths(await fs.listTree(root)));
  const next: Record<string, DriveFileState> = {};
  const folderIds = remote.folders;

  const read = (path: string) => fs.readBinaryAbsolute(absolutePath(root, path));
  const write = (path: string, data: Uint8Array) => fs.writeBinary(root, path, data, true);

  const ensureFolder = async (dir: string): Promise<string> => {
    const known = folderIds.get(dir);
    if (known) return known;
    const slash = dir.lastIndexOf('/');
    const parent = await ensureFolder(slash < 0 ? '' : dir.slice(0, slash));
    const created = await drive.createFolder(dir.slice(slash + 1), parent);
    folderIds.set(dir, created.id);
    return created.id;
  };

  const push = async (path: string, data: Uint8Array, existing?: Remote): Promise<void> => {
    let file: DriveFile;
    if (existing) file = await drive.update(existing.id, data);
    else {
      const slash = path.lastIndexOf('/');
      const parent = await ensureFolder(slash < 0 ? '' : path.slice(0, slash));
      file = await drive.upload(path.slice(slash + 1), parent, data);
    }
    next[path] = {
      localHash: await sha256(data),
      remoteId: file.id,
      remoteMd5: file.md5Checksum ?? '',
    };
    report.uploaded.push(path);
  };

  const pull = async (path: string, entry: Remote): Promise<void> => {
    const data = await drive.download(entry.id);
    await write(path, data);
    next[path] = { localHash: await sha256(data), remoteId: entry.id, remoteMd5: entry.md5 };
    report.downloaded.push(path);
  };

  const taken = new Set([...localPaths, ...remote.files.keys()]);
  const all = new Set([...localPaths, ...remote.files.keys(), ...Object.keys(previous)]);

  const processPath = async (path: string): Promise<void> => {
    const was = previous[path];
    const there = remote.files.get(path);
    const here = localPaths.has(path);

    if (!was) {
      if (here && !there) await push(path, await read(path));
      else if (!here && there) await pull(path, there);
      else if (here && there) {
        // Existem dos dois lados sem histórico: iguais → só registra; diferentes → conflito.
        const local = await read(path);
        const remoteData = await drive.download(there.id);
        if ((await sha256(local)) === (await sha256(remoteData))) {
          next[path] = { localHash: await sha256(local), remoteId: there.id, remoteMd5: there.md5 };
        } else {
          const copy = conflictName(path, taken);
          taken.add(copy);
          await write(copy, remoteData);
          report.conflicts.push(copy);
          await push(path, local, there);
        }
      }
      return;
    }

    const localData = here ? await read(path) : null;
    const localChanged = localData !== null && (await sha256(localData)) !== was.localHash;
    const remoteChanged = there !== undefined && there.md5 !== was.remoteMd5;

    if (here && there) {
      if (localChanged && remoteChanged) {
        const copy = conflictName(path, taken);
        taken.add(copy);
        await write(copy, await drive.download(there.id));
        report.conflicts.push(copy);
        await push(path, localData!, there);
      } else if (localChanged) await push(path, localData!, there);
      else if (remoteChanged) await pull(path, there);
      else next[path] = was;
    } else if (here && !there) {
      // Sumiu do Drive: se eu não mexi, a exclusão vale; se mexi, recria.
      if (localChanged) await push(path, localData!);
      else {
        await fs.remove(root, path);
        report.deletedLocal.push(path);
      }
    } else if (!here && there) {
      // Apaguei localmente: se o Drive não mudou, a exclusão vale; se mudou, restaura.
      if (remoteChanged) await pull(path, there);
      else {
        await drive.trash(there.id);
        report.deletedRemote.push(path);
      }
    }
    // Sumiu dos dois lados: o histórico some junto.
  };

  for (const path of [...all].sort()) {
    // Item do Drive que não sabemos sincronizar: fica como está, dos dois lados.
    if (remote.foreign.has(path)) {
      if (previous[path]) next[path] = previous[path];
      continue;
    }
    try {
      await processPath(path);
    } catch (err) {
      // Uma falha não derruba o resto; só autenticação inválida aborta tudo.
      if (err instanceof DriveError && (err.status === 401 || err.status === 403)) throw err;
      report.errors.push(`${path}: ${err instanceof Error ? err.message : String(err)}`);
      if (previous[path]) next[path] = previous[path];
    }
    options.onProgress?.({ folderId, files: { ...previous, ...next } });
  }

  return { state: { folderId, files: next }, report };
}
