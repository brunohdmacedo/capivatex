import { absolutePath, type Platform, type Vault } from 'capivatex-core';
import {
  buildAuthRequest,
  conflictName,
  DRIVE_SCOPE,
  DriveClient,
  exchangeCode,
  parseRedirect,
  syncWithDrive,
  validAccessToken,
  type DriveSyncReport,
  type DriveSyncState,
  type OAuthClient,
} from 'capivatex-sync';
import { type StoredAccount } from './accountActions';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export interface DriveState {
  connected: boolean;
  /** Este projeto está ligado a uma pasta do Drive e sincroniza sozinho. */
  linked: boolean;
  busy: 'connect' | 'sync' | null;
  lastSyncAt: number | null;
  lastReport: DriveSyncReport | null;
}

export const INITIAL_DRIVE: DriveState = {
  connected: false,
  linked: false,
  busy: null,
  lastSyncAt: null,
  lastReport: null,
};

export interface DriveActions {
  /** Há um client ID configurado (build ou configurações)? */
  driveConfigured(): boolean;
  loadDrive(): void;
  driveConnect(): Promise<void>;
  driveDisconnect(): Promise<void>;
  /** Liga/desliga a sincronização automática deste projeto. */
  driveLink(enabled: boolean): Promise<void>;
  driveSyncNow(): Promise<void>;
}

const stateKey = (root: string) => `capivatex.drive.state.v1:${root}`;
/** Intervalo da sincronização automática enquanto o projeto está aberto e há rede. */
const AUTO_SYNC_MS = 30_000;

interface Stored {
  linked: boolean;
  sync: DriveSyncState | null;
  lastSyncAt: number | null;
}

const read = <T>(key: string): T | null => {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown | null): void => {
  try {
    if (value === null) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Sem armazenamento: o usuário reconecta na próxima vez.
  }
};

export function createDriveActions(
  platform: Platform,
  vault: Vault,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): DriveActions {
  const patch = (p: Partial<DriveState>) => set({ drive: { ...get().drive, ...p } });
  const fetchFn = platform.httpFetch ?? ((url, init) => globalThis.fetch(url, init));
  let timer: ReturnType<typeof setInterval> | undefined;

  const oauthClient = (): OAuthClient | null => {
    const clientId = get().settings.driveClientId.trim() || platform.config?.googleClientId?.trim();
    if (!clientId) return null;
    return { clientId, clientSecret: platform.config?.googleClientSecret?.trim() || undefined };
  };

  const stored = (root: string): Stored =>
    read<Stored>(stateKey(root)) ?? { linked: false, sync: null, lastSyncAt: null };

  const stopTimer = () => {
    clearInterval(timer);
    timer = undefined;
  };

  const syncNow = async (silent: boolean): Promise<void> => {
    const { project, drive } = get();
    const client = oauthClient();
    const tokens = vault.get<StoredAccount>('drive');
    if (!project || !client || !tokens || drive.busy) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const root = project.root;
    // Resultado de um projeto já fechado/trocado não pode aparecer no atual.
    const isCurrent = () => get().project?.root === root;
    patch({ busy: 'sync' });
    try {
      // O Drive lê do disco: grava antes o que está só no editor.
      await get().saveAll();
      const drv = new DriveClient(fetchFn, () => {
        const saved = vault.get<StoredAccount>('drive');
        // Desconectado (ou cofre trancado) durante a sincronização: não ressuscita o login.
        if (!saved) throw new Error('Desconectado do Google Drive.');
        return validAccessToken(fetchFn, client, saved, (next) => {
          const current = vault.get<StoredAccount>('drive');
          // Cofre trancado no meio da sincronização: o token renovado se perde e o usuário reconecta.
          if (current) vault.set('drive', { ...current, ...next }).catch(() => undefined);
        });
      });
      const previous = stored(project.root);
      const { state, report } = await syncWithDrive({
        drive: drv,
        fs: platform.fs,
        root: project.root,
        projectName: project.name,
        state: previous.sync,
        // Grava a cada passo: uma queda de rede no meio não duplica pastas nem gera conflitos falsos.
        onProgress: (sync) => write(stateKey(root), { ...stored(root), sync }),
      });
      const lastSyncAt = Date.now();
      write(stateKey(root), { ...stored(root), sync: state, lastSyncAt });
      if (!isCurrent()) return;
      patch({ lastSyncAt, lastReport: report });
      await keepTypedEdits(report.downloaded);
      const changedLocal =
        report.downloaded.length + report.deletedLocal.length + report.conflicts.length;
      if (changedLocal > 0) await get().reloadFromDisk();
      if (report.conflicts.length > 0) {
        set({
          lastNotice: `Drive: ${report.conflicts.length} conflito(s) — veja "(conflito Drive)".`,
        });
      }
      if (report.errors.length > 0 && !silent) {
        fail(new Error(`Drive: ${report.errors.length} arquivo(s) falharam — ${report.errors[0]}`));
      }
    } catch (err) {
      // A sincronização automática não deve gritar a cada falha de rede.
      if (!silent) fail(err);
    } finally {
      patch({ busy: null });
    }
  };

  /**
   * Arquivos que o usuário digitou durante a sincronização e que o Drive acabou de trocar no
   * disco: guarda a versão do Drive como cópia antes de o editor sobrescrevê-la.
   */
  const keepTypedEdits = async (downloaded: string[]): Promise<void> => {
    const { project, docs } = get();
    if (!project) return;
    for (const path of downloaded) {
      if (!docs[path]?.dirty) continue;
      const fromDrive = await platform.fs.readBinaryAbsolute(absolutePath(project.root, path));
      const copy = conflictName(path, new Set(Object.keys(docs)));
      await platform.fs.writeBinary(project.root, copy, fromDrive, true);
    }
  };

  const startTimer = () => {
    stopTimer();
    timer = setInterval(() => void syncNow(true), AUTO_SYNC_MS);
  };

  return {
    driveConfigured: () => oauthClient() !== null,

    loadDrive() {
      stopTimer();
      const project = get().project;
      const linked = project ? stored(project.root).linked : false;
      patch({
        connected: vault.get('drive') !== undefined,
        linked,
        lastSyncAt: project ? stored(project.root).lastSyncAt : null,
        lastReport: null,
      });
      if (linked && vault.get('drive')) {
        startTimer();
        void syncNow(true);
      }
    },

    async driveConnect() {
      const client = oauthClient();
      const oauth = platform.oauth;
      if (!vault.unlocked) {
        fail(new Error('Desbloqueie o cofre (página Contas) antes de conectar ao Drive.'));
        return;
      }
      if (!client || !oauth) {
        fail(new Error('Informe o client ID do Google nas configurações do Drive.'));
        return;
      }
      patch({ busy: 'connect' });
      try {
        const redirectUri = await oauth.prepare();
        const request = await buildAuthRequest(client, redirectUri, DRIVE_SCOPE);
        const code = parseRedirect(await oauth.authorize(request.url), request.state);
        const tokens = await exchangeCode(fetchFn, client, code, request.verifier, redirectUri);
        await vault.set('drive', { ...tokens, connectedAt: Date.now() } satisfies StoredAccount);
        get().loadDrive();
        set({
          vault: { ...get().vault, accounts: { ...get().vault.accounts, drive: 'conectado' } },
        });
      } catch (err) {
        fail(err);
      } finally {
        patch({ busy: null });
      }
    },

    async driveDisconnect() {
      stopTimer();
      await vault.remove('drive');
      patch({ connected: false });
      set({ vault: { ...get().vault, accounts: { ...get().vault.accounts, drive: null } } });
    },

    async driveLink(enabled) {
      const project = get().project;
      if (!project) return;
      const previous = stored(project.root);
      write(stateKey(project.root), { ...previous, linked: enabled });
      patch({ linked: enabled });
      if (enabled) {
        startTimer();
        await syncNow(false);
      } else {
        stopTimer();
      }
    },

    driveSyncNow: () => syncNow(false),
  };
}
