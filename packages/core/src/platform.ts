import type {
  CompileProgress,
  CompileRequest,
  CompileResult,
  EngineInfo,
  FileNode,
  ProjectSummary,
  TrashedProject,
} from './types';

/** Acesso a arquivos de projeto. Implementado pelo Tauri (desktop/mobile) e OPFS (web). */
export interface NewProjectFile {
  path: string;
  content: string;
}

export interface ProjectFs {
  listProjects(): Promise<ProjectSummary[]>;
  /** Cria o projeto com os arquivos de um modelo (ou o exemplo padrão). */
  createProject(name: string, files?: NewProjectFile[]): Promise<ProjectSummary>;
  /** Cria um projeto novo a partir de um ZIP (ex.: exportado do Overleaf). */
  /** `skipped`: entradas não extraídas (links, nomes inválidos no sistema, criptografadas). */
  importZip(name: string, zip: Uint8Array): Promise<ProjectSummary & { skipped?: string[] }>;
  /** Abre um seletor de pasta nativo; retorna null se o usuário cancelar. */
  pickProjectFolder(): Promise<ProjectSummary | null>;
  listTree(root: string): Promise<FileNode[]>;
  readText(root: string, relPath: string): Promise<string>;
  writeText(root: string, relPath: string, content: string): Promise<void>;
  /** Grava bytes (upload). Falha se o arquivo existir, salvo com `overwrite`. */
  writeBinary(root: string, relPath: string, data: Uint8Array, overwrite?: boolean): Promise<void>;
  createFile(root: string, relPath: string): Promise<void>;
  createDir(root: string, relPath: string): Promise<void>;
  /** Renomeia ou move dentro do projeto; nunca sobrescreve. */
  rename(root: string, from: string, to: string): Promise<void>;
  /** Exclui (desktop: envia para a lixeira do sistema). */
  remove(root: string, relPath: string): Promise<void>;
  readBinaryAbsolute(absPath: string): Promise<Uint8Array>;
  /** Move o projeto inteiro para a lixeira do CapivaTeX (30 dias); dá para restaurar. */
  trashProject(root: string): Promise<void>;
  listTrash(): Promise<TrashedProject[]>;
  /** Traz o projeto de volta; se o nome já estiver em uso, ganha um sufixo. */
  restoreProject(id: string): Promise<ProjectSummary>;
  /** Apaga de vez um projeto da lixeira. */
  purgeTrashed(id: string): Promise<void>;
}

export interface CompilerBackend {
  detectEngines(): Promise<EngineInfo[]>;
  compile(req: CompileRequest, onProgress?: (p: CompileProgress) => void): Promise<CompileResult>;
}

export type PackageManagerKind = 'miktex' | 'texlive' | 'none';

export interface PackageInfo {
  id: string;
  title: string;
  installed: boolean;
}

/** Pacotes da distribuição TeX do sistema. O Tectonic baixa pacotes sozinho. */
export interface PackageBackend {
  kind(): Promise<PackageManagerKind>;
  list(): Promise<PackageInfo[]>;
  install(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Pacote que fornece um arquivo (ex.: "tikz-cd.sty"), ou null. */
  findForFile(file: string): Promise<string | null>;
}

export interface TexInstallStatus {
  supported: boolean;
  installed: boolean;
  /** Tamanho aproximado do download, em MB. */
  sizeMb: number;
}

export type TexInstallProgress = { stage: string; percent: number | null };

/** Instala por conta própria um TeX Live enxuto (TinyTeX), com pdfLaTeX, XeLaTeX e LuaLaTeX. */
export interface TexInstaller {
  status(): Promise<TexInstallStatus>;
  install(onProgress?: (p: TexInstallProgress) => void): Promise<void>;
  remove(): Promise<void>;
}

/** Abre o navegador para o usuário autorizar e devolve a query do redirecionamento. */
export interface OAuthLauncher {
  /** Prepara o recebimento do redirecionamento; devolve o `redirect_uri` a usar. */
  prepare(): Promise<string>;
  /** Abre `url` no navegador e espera `?code=...&state=...`. */
  authorize(url: string): Promise<string>;
}

export interface FileStat {
  kind: 'file' | 'dir';
  size: number;
  /** Muda quando o conteúdo muda (o Git usa para saber o que reler). */
  mtimeMs: number;
}

/**
 * Acesso de baixo nível a um projeto, para Git e sincronização: enxerga pastas ocultas
 * como `.git`, mas nunca a pasta interna `.capivatex`. Caminhos relativos; "" é a raiz.
 */
export interface RawFs {
  stat(root: string, relPath: string): Promise<FileStat | null>;
  readdir(root: string, relPath: string): Promise<string[]>;
  read(root: string, relPath: string): Promise<Uint8Array>;
  /** Grava (sobrescreve), criando as pastas do caminho. */
  write(root: string, relPath: string, data: Uint8Array): Promise<void>;
  mkdir(root: string, relPath: string): Promise<void>;
  /** Apaga um arquivo ou uma pasta vazia. */
  remove(root: string, relPath: string): Promise<void>;
}

export type AppUpdateEvent = 'update-available' | 'offline-ready';

/** Atualizações do próprio app (service worker da PWA). */
export interface AppUpdates {
  /** Eventos já ocorridos antes da inscrição também são entregues. */
  subscribe(listener: (event: AppUpdateEvent) => void): () => void;
  /** Ativa a versão nova e recarrega a página. */
  apply(): Promise<void>;
}

/** Versão nova do aplicativo de computador, publicada como Release no GitHub. */
export interface DesktopUpdate {
  version: string;
  page: string;
  notes: string;
  name: string;
  url: string;
  sha256: string;
  /** Dá para baixar e instalar daqui; senão o aviso leva à página de download. */
  installable: boolean;
  /** Atualização assinada pelo atualizador oficial do Tauri (a instalação não usa url/sha256). */
  signed?: boolean;
}

/** Atualização do aplicativo de computador: consulta, baixa (conferindo o SHA-256) e instala. */
export interface AppInstaller {
  /** Versão instalada (ex.: "1.12.0"). */
  version(): Promise<string>;
  check(): Promise<DesktopUpdate | null>;
  install(update: DesktopUpdate): Promise<void>;
  /** Progresso do download (0 a 100); devolve a função que desliga. */
  onProgress(cb: (percent: number) => void): Promise<() => void>;
}

/** Ponte local com o BrUMaRe (só desktop): publica os projetos e avisa quando chega uma figura. */
export interface BrumareBridge {
  publish(projects: { name: string; root: string; cited: string[] }[]): Promise<void>;
  /** Chama `cb` a cada figura gravada pelo BrUMaRe; devolve a função que desliga. */
  onReceived(cb: (e: { project: string; root: string; name: string }) => void): Promise<() => void>;
}

export interface Platform {
  kind: 'desktop' | 'mobile' | 'web';
  fs: ProjectFs;
  compiler: CompilerBackend;
  packages?: PackageBackend;
  texInstaller?: TexInstaller;
  updates?: AppUpdates;
  installer?: AppInstaller;
  /** Abre o BrUMaRe instalado; false se não há (a interface abre o site). */
  openBrumare?(): Promise<boolean>;
  raw?: RawFs;
  brumare?: BrumareBridge;
  oauth?: OAuthLauncher;
  /** Abre um endereço https no navegador do sistema. */
  openExternal?(url: string): Promise<void>;
  /** Envia um formulário POST numa nova aba (só web; no desktop não há como). */
  postForm?(action: string, fields: Record<string, string>): void;
  /** Configuração de build (ex.: `VITE_GOOGLE_CLIENT_ID`); o usuário pode sobrescrever nas configurações. */
  config?: {
    googleClientId?: string;
    googleClientSecret?: string;
    /** Servidor de contas do CapivaTeX (Supabase): URL do projeto e chave pública (anon). */
    supabaseUrl?: string;
    supabaseAnonKey?: string;
  };
  /** `fetch` para Git/Drive. No desktop vem do Rust (sem CORS); ausente = `fetch` do navegador. */
  httpFetch?: (url: string, init?: RequestInit) => Promise<Response>;
  /** Salva bytes onde o usuário escolher (desktop) ou como download (web); false = cancelado. */
  saveFile?(suggestedName: string, data: Uint8Array, mime: string): Promise<boolean>;
}
