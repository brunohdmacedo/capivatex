import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import type { BlobStore } from './blobStore';

export interface SnapshotMeta {
  id: string;
  /** Instante da criação (ms). */
  at: number;
  /** Nome dado pelo usuário; vazio nas versões automáticas. */
  label: string;
  auto: boolean;
  files: number;
  bytes: number;
  /** Impressão digital do conteúdo, para não repetir versões idênticas. */
  hash: string;
}

export interface HistoryOptions {
  /** Quantas versões automáticas manter (as nomeadas nunca são apagadas sozinhas). */
  maxAuto?: number;
  now?: () => number;
}

const DEFAULT_MAX_AUTO = 60;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', strToU8(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const canonical = (files: Readonly<Record<string, string>>): string =>
  JSON.stringify(
    Object.keys(files)
      .sort()
      .map((p) => [p, files[p]]),
  );

/**
 * Versões de um projeto: cada uma guarda o texto de todos os arquivos de texto, comprimido.
 * O índice e as versões ficam num `BlobStore`, fora da pasta do projeto (não vai para o ZIP/Git).
 */
export class ProjectHistory {
  private readonly maxAuto: number;
  private readonly now: () => number;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: BlobStore,
    private readonly projectKey: string,
    options: HistoryOptions = {},
  ) {
    this.maxAuto = options.maxAuto ?? DEFAULT_MAX_AUTO;
    this.now = options.now ?? Date.now;
  }

  private get indexKey() {
    return `history/${this.projectKey}/index`;
  }
  private blobKey(id: string) {
    return `history/${this.projectKey}/s/${id}`;
  }

  /** Serializa as operações de escrita: duas gravações simultâneas não perdem uma à outra. */
  private serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async readIndex(): Promise<SnapshotMeta[]> {
    const raw = await this.store.get(this.indexKey);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(strFromU8(raw));
      return Array.isArray(parsed) ? (parsed as SnapshotMeta[]) : [];
    } catch {
      return []; // índice corrompido: recomeça (as versões antigas ficam órfãs)
    }
  }

  private writeIndex(index: SnapshotMeta[]): Promise<void> {
    return this.store.put(this.indexKey, strToU8(JSON.stringify(index)));
  }

  /** Mais recente primeiro. */
  async list(): Promise<SnapshotMeta[]> {
    return (await this.readIndex()).sort((a, b) => b.at - a.at);
  }

  /**
   * Guarda uma versão. Devolve null se o conteúdo for igual ao da versão mais recente
   * (a menos que `force`, usado quando o usuário nomeia a versão).
   */
  save(
    files: Readonly<Record<string, string>>,
    opts: { label?: string; auto?: boolean; force?: boolean } = {},
  ): Promise<SnapshotMeta | null> {
    return this.serial(async () => {
      const index = (await this.readIndex()).sort((a, b) => b.at - a.at);
      const text = canonical(files);
      const hash = await sha256Hex(text);
      if (!opts.force && index[0]?.hash === hash) return null;
      const at = Math.max(this.now(), (index[0]?.at ?? 0) + 1);
      const meta: SnapshotMeta = {
        id: `${at.toString(36)}${hash.slice(0, 6)}`,
        at,
        label: (opts.label ?? '').trim().slice(0, 120),
        auto: opts.auto ?? false,
        files: Object.keys(files).length,
        bytes: strToU8(text).length,
        hash,
      };
      await this.store.put(this.blobKey(meta.id), zlibSync(strToU8(JSON.stringify(files))));
      let next = [meta, ...index];
      const autos = next.filter((m) => m.auto && !m.label);
      const drop = autos.slice(this.maxAuto);
      if (drop.length) {
        const ids = new Set(drop.map((m) => m.id));
        next = next.filter((m) => !ids.has(m.id));
        await Promise.all(drop.map((m) => this.store.delete(this.blobKey(m.id))));
      }
      await this.writeIndex(next);
      return meta;
    });
  }

  async load(id: string): Promise<Record<string, string>> {
    const raw = await this.store.get(this.blobKey(id));
    if (!raw) throw new Error('Versão não encontrada.');
    const parsed: unknown = JSON.parse(strFromU8(unzlibSync(raw)));
    if (typeof parsed !== 'object' || parsed === null) throw new Error('Versão corrompida.');
    return Object.fromEntries(
      Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === 'string'),
    );
  }

  remove(id: string): Promise<void> {
    return this.serial(async () => {
      await this.store.delete(this.blobKey(id));
      await this.writeIndex((await this.readIndex()).filter((m) => m.id !== id));
    });
  }

  /** Dá (ou troca) o nome de uma versão; versões nomeadas não são podadas. */
  rename(id: string, label: string): Promise<void> {
    return this.serial(async () => {
      const index = await this.readIndex();
      await this.writeIndex(
        index.map((m) => (m.id === id ? { ...m, label: label.trim().slice(0, 120) } : m)),
      );
    });
  }
}
