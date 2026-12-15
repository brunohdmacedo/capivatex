import { WebrtcProvider } from 'y-webrtc';
import type { Awareness } from 'y-protocols/awareness';
import type * as Y from 'yjs';
import type { Platform } from 'capivatex-core';
import {
  createInvite,
  decodeInvite,
  encodeInvite,
  parseSignaling,
  type Invite,
} from './collab/invite';
import {
  CollabSession,
  isCollabPath,
  MAX_COLLAB_FILE_CHARS,
  MAX_COLLAB_FILES,
} from './collab/session';
import { flattenFiles } from './lib/files';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export interface CollabState {
  status: 'off' | 'connecting' | 'on';
  role: 'host' | 'guest' | null;
  /** Código para passar a quem vai entrar (só o anfitrião vê). */
  invite: string | null;
  peers: number;
  /** Arquivos que já existem no documento compartilhado. */
  paths: string[];
}

export const INITIAL_COLLAB: CollabState = {
  status: 'off',
  role: null,
  invite: null,
  peers: 0,
  paths: [],
};

export interface CollabActions {
  /** Começa a compartilhar o projeto aberto; devolve o convite. */
  collabHost(signalingText: string): Promise<string | null>;
  /** Entra na sala de um convite; os arquivos do anfitrião chegam e substituem os de mesmo nome. */
  collabJoin(code: string): Promise<boolean>;
  collabStop(): void;
}

interface Live {
  session: CollabSession;
  provider: WebrtcProvider;
}

let live: Live | null = null;

const COLORS = ['#e11d48', '#2563eb', '#16a34a', '#d97706', '#7c3aed', '#0891b2'];

/** Texto e presença do arquivo para o editor, ou null se a colaboração não o cobre (ainda). */
export function collabBinding(
  path: string | null | undefined,
): { ytext: Y.Text; awareness: Awareness } | null {
  if (!live || !path) return null;
  const ytext = live.session.text(path);
  return ytext ? { ytext, awareness: live.provider.awareness } : null;
}

export function createCollabActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): CollabActions {
  const patch = (p: Partial<CollabState>) => set({ collab: { ...get().collab, ...p } });

  const refreshTree = async () => {
    const project = get().project;
    if (project) set({ tree: await platform.fs.listTree(project.root) });
  };

  /** Alterações de colegas entram no estado do app (e, pelo salvamento automático, no disco). */
  const onRemoteChange = (path: string, content: string) => {
    const known = get().tree.some((n) => flattenFiles([n]).some((f) => f.path === path));
    const current = get().docs[path];
    if (current?.content !== content)
      set({ docs: { ...get().docs, [path]: { content, dirty: true } } });
    patch({ paths: live?.session.paths() ?? [] });
    if (!known) void refreshTree().catch(fail);
  };

  const connect = (invite: Invite, session: CollabSession) => {
    const provider = new WebrtcProvider(invite.room, session.doc, {
      signaling: invite.signaling,
      password: invite.key,
      maxConns: 12,
    });
    const name = get().settings.gitName.trim() || get().app.user?.name || 'Eu';
    const color = COLORS[Math.floor(Math.random() * COLORS.length)]!;
    // Presença vem de colegas: nome curto e cor no formato #rrggbb, nada que vire CSS ou texto enorme.
    const cleanPresence = () => {
      for (const [id, state] of provider.awareness.getStates()) {
        if (id === provider.awareness.clientID) continue;
        const user = (state as { user?: { name?: unknown; color?: unknown } }).user;
        const color =
          typeof user?.color === 'string' && /^#[0-9a-f]{6}$/i.test(user.color)
            ? user.color
            : '#6b7280';
        const name = typeof user?.name === 'string' ? user.name.slice(0, 40) : 'Colega';
        (state as { user?: unknown }).user = { name, color, colorLight: `${color}33` };
      }
    };
    provider.awareness.on('change', cleanPresence);
    provider.awareness.setLocalStateField('user', { name, color, colorLight: `${color}33` });
    provider.on('peers', (e: { webrtcPeers: string[]; bcPeers: string[] }) =>
      patch({ peers: e.webrtcPeers.length + e.bcPeers.length, status: 'on' }),
    );
    live = { session, provider };
  };

  const stop = () => {
    const current = live;
    live = null;
    if (current) {
      current.provider.destroy();
      current.session.destroy();
    }
    set({ collab: INITIAL_COLLAB, docsEpoch: get().docsEpoch + 1 });
  };

  return {
    async collabHost(signalingText) {
      try {
        const project = get().project;
        if (!project) throw new Error('Abra um projeto para compartilhar.');
        if (live) stop();
        const invite = createInvite(parseSignaling(signalingText));
        await get().saveAll();
        const session = new CollabSession({ onRemoteChange });
        const nodes = flattenFiles(await platform.fs.listTree(project.root))
          .filter((n) => isCollabPath(n.path))
          .slice(0, MAX_COLLAB_FILES);
        for (const node of nodes) {
          const open = get().docs[node.path]?.content;
          const text = open ?? (await platform.fs.readText(project.root, node.path));
          if (text.length <= MAX_COLLAB_FILE_CHARS) session.setLocal(node.path, text);
        }
        connect(invite, session);
        const code = encodeInvite(invite);
        set({
          collab: {
            status: 'connecting',
            role: 'host',
            invite: code,
            peers: 0,
            paths: session.paths(),
          },
          docsEpoch: get().docsEpoch + 1,
        });
        return code;
      } catch (err) {
        fail(err);
        return null;
      }
    },

    async collabJoin(code) {
      try {
        if (!get().project) throw new Error('Abra (ou crie) um projeto para receber os arquivos.');
        const invite = decodeInvite(code);
        if (live) stop();
        // Os arquivos do anfitrião vão substituir os de mesmo nome: guarda antes uma versão para voltar atrás.
        await get().saveAll();
        await get().historySave('Antes de entrar na colaboração');
        const session = new CollabSession({ onRemoteChange });
        connect(invite, session);
        set({ collab: { status: 'connecting', role: 'guest', invite: null, peers: 0, paths: [] } });
        return true;
      } catch (err) {
        fail(err);
        return false;
      }
    },

    collabStop: stop,
  };
}

/** Chamado pelo store a cada mudança de documentos: manda ao grupo o que mudou fora do editor. */
export function collabPushDocs(docs: AppState['docs']): void {
  if (!live) return;
  for (const [path, doc] of Object.entries(docs)) {
    if (doc.dirty && live.session.content(path) !== doc.content)
      live.session.setLocal(path, doc.content);
  }
}
