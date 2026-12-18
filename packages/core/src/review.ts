import { strFromU8, strToU8 } from 'fflate';
import type { BlobStore } from './blobStore';

export type ReviewKind = 'comment' | 'suggestion';
export type ReviewStatus = 'open' | 'resolved' | 'accepted' | 'rejected';

export interface ReviewReply {
  author: string;
  text: string;
  at: number;
}

/** Comentário ou sugestão presa a um trecho de um arquivo (`quote` é o texto original do trecho). */
export interface ReviewItem {
  id: string;
  path: string;
  kind: ReviewKind;
  /** Posição no momento da criação; o trecho é reencontrado pelo texto (`quote`) se mudar. */
  from: number;
  to: number;
  quote: string;
  /** Sugestão: texto que substitui `quote`. */
  replacement?: string;
  text: string;
  author: string;
  at: number;
  status: ReviewStatus;
  replies: ReviewReply[];
}

export const REVIEW_LIMITS = { text: 4000, quote: 2000, items: 500, replies: 100 } as const;

/** Onde o trecho está agora, ou null se ele sumiu do texto. */
export function locateItem(
  content: string,
  item: Pick<ReviewItem, 'from' | 'to' | 'quote'>,
): { from: number; to: number } | null {
  const { quote } = item;
  if (quote === '') return null;
  if (content.slice(item.from, item.to) === quote) return { from: item.from, to: item.to };
  let best: number | null = null;
  for (let i = content.indexOf(quote); i !== -1; i = content.indexOf(quote, i + 1)) {
    if (best === null || Math.abs(i - item.from) < Math.abs(best - item.from)) best = i;
  }
  return best === null ? null : { from: best, to: best + quote.length };
}

/** Texto com a sugestão aplicada, ou null se o trecho original não existe mais. */
export function applySuggestion(content: string, item: ReviewItem): string | null {
  if (item.kind !== 'suggestion' || item.replacement === undefined) return null;
  const at = locateItem(content, item);
  return at ? content.slice(0, at.from) + item.replacement + content.slice(at.to) : null;
}

/** Valida o que foi lido do armazenamento (que pode ter sido adulterado ou ser de outra versão). */
export function sanitizeReviewItems(raw: unknown): ReviewItem[] {
  if (!Array.isArray(raw)) return [];
  const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const out: ReviewItem[] = [];
  for (const r of raw.slice(0, REVIEW_LIMITS.items)) {
    if (typeof r !== 'object' || r === null) continue;
    const o = r as Record<string, unknown>;
    const kind: ReviewKind = o.kind === 'suggestion' ? 'suggestion' : 'comment';
    const status = (['open', 'resolved', 'accepted', 'rejected'] as const).find(
      (s) => s === o.status,
    );
    if (typeof o.id !== 'string' || typeof o.path !== 'string' || !status) continue;
    out.push({
      id: o.id.slice(0, 64),
      path: o.path,
      kind,
      from: num(o.from),
      to: num(o.to),
      quote: str(o.quote, REVIEW_LIMITS.quote),
      replacement: kind === 'suggestion' ? str(o.replacement, REVIEW_LIMITS.quote) : undefined,
      text: str(o.text, REVIEW_LIMITS.text),
      author: str(o.author, 80) || '—',
      at: num(o.at),
      status,
      replies: (Array.isArray(o.replies) ? o.replies : [])
        .slice(0, REVIEW_LIMITS.replies)
        .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
        .map((x) => ({
          author: str(x.author, 80) || '—',
          text: str(x.text, REVIEW_LIMITS.text),
          at: num(x.at),
        })),
    });
  }
  return out;
}

export type NewReviewItem = Omit<ReviewItem, 'id' | 'at' | 'status' | 'replies'>;

/** Comentários e sugestões de um projeto, guardados fora da pasta do projeto (não vão ao ZIP/Git). */
export class ProjectReview {
  private queue: Promise<unknown> = Promise.resolve();
  private counter = 0;

  constructor(
    private readonly store: BlobStore,
    private readonly projectKey: string,
    private readonly now: () => number = Date.now,
  ) {}

  private get key() {
    return `review/${this.projectKey}`;
  }

  private serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  async list(): Promise<ReviewItem[]> {
    const raw = await this.store.get(this.key);
    if (!raw) return [];
    try {
      return sanitizeReviewItems(JSON.parse(strFromU8(raw)));
    } catch {
      return [];
    }
  }

  private write(items: ReviewItem[]) {
    return this.store.put(this.key, strToU8(JSON.stringify(items)));
  }

  add(input: NewReviewItem): Promise<ReviewItem> {
    return this.serial(async () => {
      const items = await this.list();
      if (items.length >= REVIEW_LIMITS.items) throw new Error('Limite de comentários atingido.');
      const text = input.text.trim().slice(0, REVIEW_LIMITS.text);
      if (!text && input.kind === 'comment') throw new Error('Escreva o comentário.');
      const at = this.now();
      const item: ReviewItem = {
        ...input,
        text,
        quote: input.quote.slice(0, REVIEW_LIMITS.quote),
        id: `${at.toString(36)}${(this.counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        at,
        status: 'open',
        replies: [],
      };
      await this.write([...items, item]);
      return item;
    });
  }

  update(id: string, change: (item: ReviewItem) => ReviewItem): Promise<void> {
    return this.serial(async () => {
      const items = await this.list();
      await this.write(items.map((i) => (i.id === id ? change(i) : i)));
    });
  }

  remove(id: string): Promise<void> {
    return this.serial(async () => {
      await this.write((await this.list()).filter((i) => i.id !== id));
    });
  }

  /** Apaga os itens de um arquivo (ex.: o arquivo foi excluído). */
  removeForPath(path: string): Promise<void> {
    return this.serial(async () => {
      await this.write((await this.list()).filter((i) => i.path !== path));
    });
  }
}
