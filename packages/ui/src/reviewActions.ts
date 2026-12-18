import {
  applySuggestion,
  ProjectReview,
  type Platform,
  type ReviewItem,
  type ReviewKind,
  type ReviewStatus,
} from 'capivatex-core';
import { createBlobStore } from './lib/idbBlobStore';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export interface ReviewDraft {
  kind: ReviewKind;
  path: string;
  from: number;
  to: number;
  quote: string;
}

export interface ReviewState {
  items: ReviewItem[];
  open: boolean;
  draft: ReviewDraft | null;
}

export const INITIAL_REVIEW: ReviewState = { items: [], open: false, draft: null };

export interface ReviewActions {
  /** Carrega os comentários do projeto aberto (lista vazia sem projeto). */
  reviewLoad(): Promise<void>;
  reviewSetOpen(open: boolean): void;
  /** Começa um comentário/sugestão sobre a seleção; sem seleção, avisa. */
  reviewBegin(kind: ReviewKind, selection: { from: number; to: number; text: string }): void;
  reviewCancelDraft(): void;
  reviewSubmit(text: string, replacement?: string): Promise<boolean>;
  reviewReply(id: string, text: string): Promise<void>;
  reviewSetStatus(id: string, status: ReviewStatus): Promise<void>;
  reviewDelete(id: string): Promise<void>;
  /** Aplica a sugestão no texto (que fica como alteração não salva até o salvamento automático). */
  reviewAccept(id: string): Promise<boolean>;
}

export function createReviewActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): ReviewActions {
  const blobs = createBlobStore();
  const stores = new Map<string, ProjectReview>();

  const forRoot = (root: string) => {
    let s = stores.get(root);
    if (!s) stores.set(root, (s = new ProjectReview(blobs, root)));
    return s;
  };
  const current = () => {
    const project = get().project;
    if (!project) throw new Error('Abra um projeto.');
    return forRoot(project.root);
  };
  const patch = (p: Partial<ReviewState>) => set({ review: { ...get().review, ...p } });
  const author = () => get().settings.gitName.trim() || get().app.user?.name || 'Eu';
  const reload = async () => {
    const root = get().project?.root;
    const items = root ? await forRoot(root).list() : [];
    if (get().project?.root === root) patch({ items });
  };
  /** Executa a alteração e recarrega a lista; erros viram aviso. */
  const run = async (task: () => Promise<unknown>): Promise<boolean> => {
    try {
      await task();
      await reload();
      return true;
    } catch (err) {
      fail(err);
      return false;
    }
  };

  return {
    async reviewLoad() {
      try {
        patch({ draft: null });
        await reload();
      } catch (err) {
        fail(err);
      }
    },

    reviewSetOpen(open) {
      patch({ open, draft: open ? get().review.draft : null });
    },

    reviewBegin(kind, selection) {
      const path = get().activePath;
      if (!path) return;
      if (!selection.text.trim()) {
        set({ lastError: 'Selecione um trecho do texto primeiro.' });
        return;
      }
      patch({
        open: true,
        draft: { kind, path, from: selection.from, to: selection.to, quote: selection.text },
      });
    },

    reviewCancelDraft() {
      patch({ draft: null });
    },

    async reviewSubmit(text, replacement) {
      const draft = get().review.draft;
      if (!draft) return false;
      const ok = await run(() =>
        current().add({
          ...draft,
          text,
          author: author(),
          replacement: draft.kind === 'suggestion' ? (replacement ?? '') : undefined,
        }),
      );
      if (ok) patch({ draft: null });
      return ok;
    },

    async reviewReply(id, text) {
      const clean = text.trim();
      if (!clean) return;
      await run(() =>
        current().update(id, (i) => ({
          ...i,
          replies: [...i.replies, { author: author(), text: clean.slice(0, 4000), at: Date.now() }],
        })),
      );
    },

    async reviewSetStatus(id, status) {
      await run(() => current().update(id, (i) => ({ ...i, status })));
    },

    async reviewDelete(id) {
      await run(() => current().remove(id));
    },

    async reviewAccept(id) {
      const item = get().review.items.find((i) => i.id === id);
      const project = get().project;
      if (!item || !project) return false;
      try {
        const open = get().docs[item.path];
        const content = open?.content ?? (await platform.fs.readText(project.root, item.path));
        const next = applySuggestion(content, item);
        if (next === null)
          throw new Error('O trecho original mudou ou sumiu; não dá para aplicar a sugestão.');
        // docsEpoch muda a chave do editor, que recarrega o texto novo.
        set({
          docs: { ...get().docs, [item.path]: { content: next, dirty: true } },
          docsEpoch: get().docsEpoch + 1,
        });
        await current().update(id, (i) => ({ ...i, status: 'accepted' }));
        await reload();
        void get().saveAll();
        return true;
      } catch (err) {
        fail(err);
        return false;
      }
    },
  };
}
