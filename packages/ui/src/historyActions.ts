import {
  ProjectHistory,
  type FileDiff,
  type Platform,
  type SnapshotMeta,
  compareFiles,
} from 'capivatex-core';
import { createBlobStore } from './lib/idbBlobStore';
import { flattenFiles, isTextFile } from './lib/files';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

/** Entre duas versões automáticas, no mínimo este intervalo. */
const AUTO_INTERVAL_MS = 5 * 60_000;
/** Arquivos de texto maiores que isto ficam fora das versões (dados, não fonte). */
const MAX_FILE_BYTES = 2 * 1024 * 1024;

export interface HistoryActions {
  historyList(): Promise<SnapshotMeta[]>;
  /** Cria uma versão com nome (salva o editor antes). */
  historySave(label: string): Promise<void>;
  /** Alterações da versão `id` até o estado atual do projeto. */
  historyCompare(
    id: string,
  ): Promise<{ files: FileDiff[]; from: Record<string, string>; to: Record<string, string> }>;
  /** Restaura tudo (`path` ausente) ou só um arquivo. Antes, guarda o estado atual. */
  historyRestore(id: string, path?: string): Promise<boolean>;
  historyDelete(id: string): Promise<void>;
  historyRename(id: string, label: string): Promise<void>;
  /** Versão automática, no máximo uma a cada 5 minutos e só se algo mudou. */
  historyAutoSnapshot(): Promise<void>;
}

export function createHistoryActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): HistoryActions {
  const blobs = createBlobStore();
  const histories = new Map<string, ProjectHistory>();
  const lastAuto = new Map<string, number>();

  const forProject = (root: string): ProjectHistory => {
    let h = histories.get(root);
    if (!h) histories.set(root, (h = new ProjectHistory(blobs, root)));
    return h;
  };
  const current = () => {
    const project = get().project;
    if (!project) throw new Error('Abra um projeto.');
    return { root: project.root, history: forProject(project.root) };
  };

  /** Texto de todos os arquivos de texto do projeto, como estão no disco. */
  async function readProjectText(root: string): Promise<Record<string, string>> {
    const tree = await platform.fs.listTree(root);
    const files: Record<string, string> = {};
    for (const node of flattenFiles(tree)) {
      if (!isTextFile(node.path)) continue;
      const text = await platform.fs.readText(root, node.path);
      if (text.length <= MAX_FILE_BYTES) files[node.path] = text;
    }
    return files;
  }

  return {
    async historyList() {
      try {
        return await current().history.list();
      } catch (err) {
        fail(err);
        return [];
      }
    },

    async historySave(label) {
      try {
        const { root, history } = current();
        await get().saveAll();
        await history.save(await readProjectText(root), { label: label || 'Versão', force: true });
        set({ lastNotice: '✓ Versão salva' });
      } catch (err) {
        fail(err);
      }
    },

    async historyCompare(id) {
      const { root, history } = current();
      await get().saveAll();
      const [from, to] = [await history.load(id), await readProjectText(root)];
      return { files: compareFiles(from, to), from, to };
    },

    async historyRestore(id, path) {
      try {
        const { root, history } = current();
        await get().saveAll();
        const now = await readProjectText(root);
        const target = await history.load(id);
        // Rede de segurança: o estado atual vira uma versão antes de qualquer troca.
        await history.save(now, { label: 'Antes de restaurar', force: true });
        const wanted = path === undefined ? target : { [path]: target[path] };
        if (path !== undefined && target[path] === undefined)
          throw new Error('Este arquivo não existe nessa versão.');
        for (const [file, text] of Object.entries(wanted)) {
          if (text !== undefined && now[file] !== text)
            await platform.fs.writeText(root, file, text);
        }
        if (path === undefined) {
          for (const file of Object.keys(now)) {
            if (!(file in target)) await platform.fs.remove(root, file);
          }
        }
        // O editor mostra o que está no disco: troca os documentos abertos.
        const { docs, activePath } = get();
        const nextDocs = { ...docs };
        for (const file of Object.keys(docs)) {
          const text = path === undefined || file === path ? target[file] : undefined;
          if (text !== undefined) nextDocs[file] = { content: text, dirty: false };
          else if (path === undefined) delete nextDocs[file];
        }
        // docsEpoch muda a chave do editor, que então recarrega o texto restaurado.
        set({
          docs: nextDocs,
          docsEpoch: get().docsEpoch + 1,
          activePath: activePath && nextDocs[activePath] ? activePath : null,
        });
        await get().refreshTree();
        set({ lastNotice: '✓ Versão restaurada' });
        return true;
      } catch (err) {
        fail(err);
        return false;
      }
    },

    async historyDelete(id) {
      try {
        await current().history.remove(id);
      } catch (err) {
        fail(err);
      }
    },

    async historyRename(id, label) {
      try {
        await current().history.rename(id, label);
      } catch (err) {
        fail(err);
      }
    },

    async historyAutoSnapshot() {
      const project = get().project;
      if (!project) return;
      const last = lastAuto.get(project.root) ?? 0;
      if (Date.now() - last < AUTO_INTERVAL_MS) return;
      lastAuto.set(project.root, Date.now());
      try {
        await forProject(project.root).save(await readProjectText(project.root), { auto: true });
      } catch {
        // Histórico é um extra: não pode atrapalhar a compilação.
      }
    },
  };
}
