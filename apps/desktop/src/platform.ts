import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { fetch as tauriFetch } from '@tauri-apps/plugin-http';
import { openUrl } from '@tauri-apps/plugin-opener';
import { TauriCompilerBackend } from 'capivatex-compiler';
import type {
  DesktopUpdate,
  FileNode,
  FileStat,
  RawFs,
  NewProjectFile,
  PackageBackend,
  PackageInfo,
  PackageManagerKind,
  Platform,
  ProjectFs,
  TexInstaller,
  TexInstallProgress,
  TexInstallStatus,
  ProjectSummary,
  TrashedProject,
} from 'capivatex-core';

/** Envia bytes crus ao Rust; os metadados vão em cabeçalhos codificados. */
function invokeRaw<T>(cmd: string, data: Uint8Array, headers: Record<string, string>): Promise<T> {
  const encoded = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k, encodeURIComponent(v)]),
  );
  return invoke<T>(cmd, data, { headers: encoded });
}

class TauriProjectFs implements ProjectFs {
  listProjects(): Promise<ProjectSummary[]> {
    return invoke('list_projects');
  }
  createProject(name: string, files?: NewProjectFile[]): Promise<ProjectSummary> {
    return invoke('create_project', { name, files: files ?? null });
  }
  importZip(name: string, zip: Uint8Array): Promise<ProjectSummary & { skipped?: string[] }> {
    return invokeRaw('import_zip', zip, { 'x-name': name });
  }
  writeBinary(root: string, relPath: string, data: Uint8Array, overwrite = false): Promise<void> {
    return invokeRaw('write_binary', data, {
      'x-root': root,
      'x-path': relPath,
      'x-overwrite': overwrite ? '1' : '0',
    });
  }
  createFile(root: string, relPath: string): Promise<void> {
    return invoke('create_file', { root, relPath });
  }
  createDir(root: string, relPath: string): Promise<void> {
    return invoke('create_dir', { root, relPath });
  }
  rename(root: string, from: string, to: string): Promise<void> {
    return invoke('rename_path', { root, from, to });
  }
  remove(root: string, relPath: string): Promise<void> {
    return invoke('delete_path', { root, relPath });
  }
  trashProject(root: string): Promise<void> {
    return invoke('trash_project', { root });
  }
  listTrash(): Promise<TrashedProject[]> {
    return invoke('list_trash');
  }
  restoreProject(id: string): Promise<ProjectSummary> {
    return invoke('restore_project', { id });
  }
  purgeTrashed(id: string): Promise<void> {
    return invoke('purge_trashed', { id });
  }
  pickProjectFolder(): Promise<ProjectSummary | null> {
    // O diálogo é aberto pelo Rust: a interface nunca envia caminhos arbitrários.
    return invoke('pick_project_folder');
  }
  listTree(root: string): Promise<FileNode[]> {
    return invoke('list_tree', { root });
  }
  readText(root: string, relPath: string): Promise<string> {
    return invoke('read_text', { root, relPath });
  }
  writeText(root: string, relPath: string, content: string): Promise<void> {
    return invoke('write_text', { root, relPath, content });
  }
  async readBinaryAbsolute(absPath: string): Promise<Uint8Array> {
    const buf = await invoke<ArrayBuffer>('read_binary', { path: absPath });
    return new Uint8Array(buf);
  }
}

class TauriPackages implements PackageBackend {
  async kind(): Promise<PackageManagerKind> {
    return (await invoke<{ kind: PackageManagerKind }>('package_manager')).kind;
  }
  list(): Promise<PackageInfo[]> {
    return invoke('list_packages');
  }
  install(id: string): Promise<void> {
    return invoke('install_package', { id });
  }
  remove(id: string): Promise<void> {
    return invoke('remove_package', { id });
  }
  findForFile(file: string): Promise<string | null> {
    return invoke('find_package_for_file', { file });
  }
}

/** Erros "ENOENT: caminho" do Rust ganham `code`, como o isomorphic-git espera. */
function withCode(err: unknown): never {
  const message = err instanceof Error ? err.message : String(err);
  const code = /^(ENOENT|ENOTEMPTY)\b/.exec(message)?.[1];
  throw Object.assign(new Error(message), code ? { code } : {});
}

class TauriRawFs implements RawFs {
  stat(root: string, rel: string): Promise<FileStat | null> {
    return invoke<FileStat | null>('raw_stat', { root, rel }).catch(withCode);
  }
  readdir(root: string, rel: string): Promise<string[]> {
    return invoke<string[]>('raw_readdir', { root, rel }).catch(withCode);
  }
  async read(root: string, rel: string): Promise<Uint8Array> {
    const buf = await invoke<ArrayBuffer>('raw_read', { root, rel }).catch(withCode);
    return new Uint8Array(buf);
  }
  write(root: string, rel: string, data: Uint8Array): Promise<void> {
    return invokeRaw<void>('raw_write', data, { 'x-root': root, 'x-path': rel }).catch(withCode);
  }
  mkdir(root: string, rel: string): Promise<void> {
    return invoke<void>('raw_mkdir', { root, rel }).catch(withCode);
  }
  remove(root: string, rel: string): Promise<void> {
    return invoke<void>('raw_remove', { root, rel }).catch(withCode);
  }
}

class TauriTexInstaller implements TexInstaller {
  async status(): Promise<TexInstallStatus> {
    return invoke<TexInstallStatus>('tinytex_status');
  }
  async install(onProgress?: (p: TexInstallProgress) => void): Promise<void> {
    const unlisten = await listen<TexInstallProgress>('tinytex://progress', (e) =>
      onProgress?.(e.payload),
    );
    try {
      await invoke('tinytex_install');
    } finally {
      unlisten();
    }
  }
  remove(): Promise<void> {
    return invoke('tinytex_remove');
  }
}

const BUILD_CONFIG = {
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined,
  googleClientSecret: import.meta.env.VITE_GOOGLE_CLIENT_SECRET as string | undefined,
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL as string | undefined,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
};

export function createTauriPlatform(): Platform {
  return {
    kind: 'desktop',
    fs: new TauriProjectFs(),
    compiler: new TauriCompilerBackend(),
    packages: new TauriPackages(),
    texInstaller: new TauriTexInstaller(),
    raw: new TauriRawFs(),
    brumare: {
      publish: (projects) => invoke('ponte_publicar', { projetos: projects }),
      async onReceived(cb) {
        return listen<{ projeto: string; raiz: string; nome: string }>('brumare-recebido', (e) =>
          cb({ project: e.payload.projeto, root: e.payload.raiz, name: e.payload.nome }),
        );
      },
    },
    config: BUILD_CONFIG,
    openExternal: (url) => openUrl(url),
    openBrumare: () => invoke<boolean>('open_brumare'),
    installer: {
      version: () => getVersion(),
      check: () => invoke<DesktopUpdate | null>('check_update'),
      install: (u) =>
        u.signed
          ? invoke('install_signed_update')
          : invoke('install_update', { url: u.url, sha256: u.sha256, name: u.name }),
      onProgress: (cb) => listen<number>('update-progress', (e) => cb(e.payload)),
    },
    oauth: {
      // Loopback (RFC 8252): o Rust escuta em 127.0.0.1 e o navegador do sistema volta para lá.
      async prepare() {
        return `http://127.0.0.1:${await invoke<number>('oauth_bind')}/callback`;
      },
      async authorize(url) {
        // Só um redirecionamento com o mesmo `state` da URL encerra a espera.
        const expectedState = new URL(url).searchParams.get('state') ?? '';
        const wait = invoke<string>('oauth_wait', { expectedState });
        await openUrl(url);
        return wait;
      },
    },
    // Git/Drive passam pelo Rust: sem CORS e restrito a https:// pela capability.
    httpFetch: (url, init) => tauriFetch(url, init),
    // O destino é escolhido no diálogo nativo aberto pelo Rust.
    saveFile: (name, data) => invokeRaw<boolean>('save_file', data, { 'x-name': name }),
  };
}
