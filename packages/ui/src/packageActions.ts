import type { PackageInfo, PackageManagerKind, Platform } from 'capivatex-core';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export interface PackagesState {
  kind: PackageManagerKind | null;
  list: PackageInfo[];
  loading: boolean;
  /** Pacote sendo instalado/removido. */
  busy: string | null;
  /** Falha ao listar; o diálogo não tenta de novo sozinho (evita repetir em laço). */
  error: string | null;
}

export const INITIAL_PACKAGES: PackagesState = {
  kind: null,
  list: [],
  loading: false,
  busy: null,
  error: null,
};

export interface PackageActions {
  loadPackages(): Promise<void>;
  installPackage(id: string): Promise<boolean>;
  removePackage(id: string): Promise<boolean>;
  /** Descobre e instala o pacote que fornece `file`; devolve o id instalado. */
  installForFile(file: string): Promise<string | null>;
}

export function createPackageActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): PackageActions {
  const patch = (p: Partial<PackagesState>) => set({ packages: { ...get().packages, ...p } });
  const backend = platform.packages;

  const change = async (id: string, installed: boolean): Promise<boolean> => {
    if (!backend || get().packages.busy) return false;
    patch({ busy: id });
    try {
      await (installed ? backend.install(id) : backend.remove(id));
      patch({ list: get().packages.list.map((p) => (p.id === id ? { ...p, installed } : p)) });
      return true;
    } catch (err) {
      fail(err);
      return false;
    } finally {
      patch({ busy: null });
    }
  };

  return {
    async loadPackages() {
      if (!backend) {
        patch({ kind: 'none' });
        return;
      }
      patch({ loading: true, error: null });
      try {
        const kind = await backend.kind();
        const list = kind === 'none' ? [] : await backend.list();
        patch({ kind, list });
      } catch (err) {
        patch({ error: err instanceof Error ? err.message : String(err) });
        fail(err);
      } finally {
        patch({ loading: false });
      }
    },

    installPackage: (id) => change(id, true),
    removePackage: (id) => change(id, false),

    async installForFile(file) {
      if (!backend) return null;
      patch({ busy: file });
      let id: string | null = null;
      try {
        id = await backend.findForFile(file);
      } catch (err) {
        fail(err);
      } finally {
        patch({ busy: null });
      }
      if (!id) {
        fail(new Error(`Nenhum pacote fornece "${file}".`));
        return null;
      }
      return (await change(id, true)) ? id : null;
    },
  };
}
