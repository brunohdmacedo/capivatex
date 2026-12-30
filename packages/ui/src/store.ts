import {
  createPhotoActions,
  INITIAL_PHOTO,
  type PhotoActions,
  type PhotoState,
} from './photoActions';
import {
  createTexInstallActions,
  INITIAL_TEX_INSTALL,
  type TexInstallActions,
  type TexInstallState,
} from './texInstallActions';
import {
  createOverleafLiveActions,
  INITIAL_OVERLEAF_LIVE,
  type OverleafLiveActions,
  type OverleafLiveState,
} from './overleafLive';
import {
  createRemoteActions,
  INITIAL_REMOTE,
  type RemoteActions,
  type RemoteState,
} from './remoteActions';
import {
  collabPushDocs,
  createCollabActions,
  INITIAL_COLLAB,
  type CollabActions,
  type CollabState,
} from './collabActions';
import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  isProjectFile,
  BRUMARE_LEGACY_DIR,
  BRUMARE_TEX_DIR,
  ensureBrumareDefinition,
  migrateBrumareTex,
  planBrumareMigration,
  absolutePath,
  parseLatexLog,
  parseSynctexGz,
  forwardSearch,
  inverseSearch,
  type PdfRect,
  type Synctex,
  type CompileResult,
  type EngineId,
  type EngineInfo,
  type FileNode,
  type FixAction,
  type LogEntry,
  type NewProjectFile,
  type Platform,
  type ProjectIndex,
  type ProjectSummary,
  EMPTY_INDEX,
  MemoryKeyValue,
  applyTextFix,
  buildProjectIndex,
  Vault,
  docxToProjectZip,
} from 'capivatex-core';
import type { Locale } from './i18n';
import {
  createDriveActions,
  INITIAL_DRIVE,
  type DriveActions,
  type DriveState,
} from './driveActions';
import { createExportActions, type ExportActions } from './exportActions';
import { createFileActions, type FileActions } from './fileActions';
import {
  createAccountActions,
  INITIAL_VAULT,
  type AccountActions,
  type VaultState,
} from './accountActions';
import { summarizeTree, type ProjectOverview } from './lib/overview';
import {
  createAppAccountActions,
  INITIAL_APP_ACCOUNT,
  SYNCED_SETTINGS,
  type AppAccountActions,
  type AppAccountState,
} from './appAccountActions';
import {
  createReviewActions,
  INITIAL_REVIEW,
  type ReviewActions,
  type ReviewState,
} from './reviewActions';
import { createHistoryActions, type HistoryActions } from './historyActions';
import {
  createTrashActions,
  INITIAL_TRASH,
  type TrashActions,
  type TrashState,
} from './trashActions';
import { createBrumareActions, type BrumareActions } from './brumareActions';
import { createTikzActions, INITIAL_TIKZ, type TikzActions, type TikzState } from './tikzActions';
import { createGitActions, INITIAL_GIT, type GitActions, type GitState } from './gitActions';
import {
  INITIAL_PACKAGES,
  createPackageActions,
  type PackageActions,
  type PackagesState,
} from './packageActions';
import { guessMainFile, isTextFile } from './lib/files';
import { createSerial } from './lib/serial';

export type ThemeMode = 'light' | 'dark' | 'system';
/** Área de trabalho: só o código, só o PDF ou os dois lado a lado. */
export type ViewMode = 'code' | 'split' | 'pdf';
export type SpellLang = 'off' | 'pt-BR' | 'en-US';

export interface Settings {
  theme: ThemeMode;
  fontSize: number;
  locale: Locale;
  viewMode: ViewMode;
  engine: EngineId;
  autoCompile: boolean;
  /** MiKTeX: instala pacotes faltantes durante a compilação. */
  autoInstall: boolean;
  /** Autor dos commits Git (fica só neste aparelho). */
  gitName: string;
  gitEmail: string;
  /** Web: proxy CORS para push/pull. Vazio = desativado. */
  gitCorsProxy: string;
  /** Client ID OAuth do Google (sobrescreve o do build). */
  driveClientId: string;
  /** Client IDs OAuth (públicos) do GitHub e do OneDrive. */
  githubClientId: string;
  onedriveClientId: string;
  /** Servidor de contas (Supabase): sobrescreve o do build. A chave anon é pública. */
  accountUrl: string;
  accountKey: string;
  /** Correção ortográfica do navegador: desligada ou o idioma do texto. */
  spellLang: SpellLang;
  /** Leitura de manuscrito por IA na nuvem (envia as páginas à API). Desligada por padrão. */
  cloudVision: boolean;
}

export interface OpenDoc {
  content: string;
  dirty: boolean;
}

export type CompileStatus = 'idle' | 'running' | 'success' | 'error';

export interface Jump {
  path: string;
  line: number;
  nonce: number;
}

export interface PdfHighlight {
  rects: PdfRect[];
  nonce: number;
}

export interface AppState
  extends
    FileActions,
    PackageActions,
    ExportActions,
    GitActions,
    DriveActions,
    AccountActions,
    AppAccountActions,
    HistoryActions,
    ReviewActions,
    CollabActions,
    RemoteActions,
    OverleafLiveActions,
    TexInstallActions,
    PhotoActions,
    TikzActions,
    TrashActions,
    BrumareActions {
  settings: Settings;
  projects: ProjectSummary[];
  project: ProjectSummary | null;
  tree: FileNode[];
  projectIndex: ProjectIndex;
  mainFile: string | null;
  activePath: string | null;
  docs: Record<string, OpenDoc>;
  engines: EngineInfo[];
  compileStatus: CompileStatus;
  compileActivity: string | null;
  result: CompileResult | null;
  entries: LogEntry[];
  pdfData: Uint8Array | null;
  synctex: Synctex | null;
  pdfHighlight: PdfHighlight | null;
  jump: Jump | null;
  lastError: string | null;
  /** Mensagem de sucesso (ex.: arquivo exportado), mostrada como aviso. */
  lastNotice: string | null;
  packages: PackagesState;
  git: GitState;
  drive: DriveState;
  vault: VaultState;
  app: AppAccountState;
  review: ReviewState;
  collab: CollabState;
  remote: RemoteState;
  overleafLive: OverleafLiveState;
  texInstallState: TexInstallState;
  photo: PhotoState;
  tikz: TikzState;
  trash: TrashState;
  platformKind: Platform['kind'];
  /** Abre um link no navegador do sistema (só http/https). */
  openExternal: (url: string) => Promise<void>;
  /** Abre o BrUMaRe instalado; sem ele, o site do BrUMaRe no navegador. */
  openBrumare: () => Promise<void>;
  /** Atualização do aplicativo de computador (ausente na web, que se atualiza pelo service worker). */
  installer?: Platform['installer'];
  /** Atualizações da PWA (só web): alimentam o indicador de versão. */
  appUpdates?: Platform['updates'];
  /** Muda quando arquivos abertos são recarregados do disco (Git, Drive): o editor reabre. */
  docsEpoch: number;
  /** Sobe a cada leitura do disco (figuras abertas se relêem); `docsEpoch` só sobe se o texto mudou. */
  diskEpoch: number;

  updateSettings(patch: Partial<Settings>, fromRemote?: boolean): void;
  loadProjects(): Promise<void>;
  /** Resumo de um projeto (arquivos, pastas) para a página inicial. */
  projectOverview(root: string): Promise<ProjectOverview>;
  createProject(name: string, files?: NewProjectFile[]): Promise<void>;
  importZip(name: string, zip: Uint8Array): Promise<void>;
  /** Converte um .docx do Word em projeto LaTeX (texto, títulos, listas, tabelas, figuras, equações). */
  importDocx(name: string, docx: Uint8Array): Promise<void>;
  pickProjectFolder(): Promise<void>;
  openProject(project: ProjectSummary): Promise<void>;
  closeProject(): Promise<void>;
  refreshTree(): Promise<void>;
  /** Reindexa rótulos, referências e arquivos do projeto para o autocompletar. */
  refreshProjectIndex(): Promise<void>;
  openFile(path: string): Promise<void>;
  editActive(content: string): void;
  saveAll(): Promise<void>;
  /** Atualiza a definição de \\brumare para seguir o .tex enviado pelo BrUMaRe; true se mudou algo. */
  ensureBrumare(): Promise<boolean>;
  /** Lê os bytes de um arquivo do projeto (para visualizar imagens e PDFs). */
  readProjectFile(path: string): Promise<Uint8Array>;
  setMainFile(path: string): void;
  detectEngines(): Promise<void>;
  compile(): Promise<void>;
  /** Código → PDF: destaca no PDF a linha do arquivo ativo. */
  syncToPdf(line: number): void;
  /** PDF → código: posição em pontos PDF (origem no topo). */
  syncToSource(page: number, x: number, y: number): Promise<void>;
  jumpTo(path: string | undefined, line: number | undefined): Promise<void>;
  /** Botão "Corrigir" do painel de log: aplica a correção sugerida e compila de novo. */
  applyFix(fix: FixAction, entry: LogEntry): Promise<void>;
  clearError(): void;
  clearNotice(): void;
  /** Relê do disco os arquivos abertos sem alterações pendentes e a árvore. */
  reloadFromDisk(): Promise<void>;
}

const SETTINGS_KEY = 'capivatex.settings.v1';

const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  fontSize: 14,
  locale: 'pt-BR',
  viewMode: 'split',
  engine: 'tectonic',
  autoCompile: true,
  autoInstall: true,
  gitName: '',
  gitEmail: '',
  gitCorsProxy: '',
  driveClientId: '',
  githubClientId: '',
  onedriveClientId: '',
  accountUrl: '',
  accountKey: '',
  spellLang: 'off',
  cloudVision: false,
};

function loadSettings(): Settings {
  try {
    const raw = globalThis.localStorage?.getItem(SETTINGS_KEY);
    return raw
      ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) }
      : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function persistSettings(settings: Settings): void {
  try {
    globalThis.localStorage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Armazenamento indisponível (modo privado): as preferências ficam só na sessão.
  }
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Escolhe um motor disponível, preferindo o configurado. */
export function pickEngine(preferred: EngineId, engines: EngineInfo[]): EngineId {
  const available = engines.filter((e) => e.available);
  if (available.some((e) => e.id === preferred)) return preferred;
  return available[0]?.id ?? preferred;
}

const INDEX_FILE_LIMIT = 300;

export type AppStore = StoreApi<AppState>;

export function createAppStore(platform: Platform): AppStore {
  const vault = new Vault(globalThis.localStorage ?? new MemoryKeyValue());
  const store = createStore<AppState>()((set, get) => {
    const fail = (err: unknown) => set({ lastError: message(err) });
    const serial = createSerial();
    const writeDirty = async () => {
      const { project, docs } = get();
      if (!project) return;
      const dirty = Object.entries(docs).filter(([, d]) => d.dirty);
      if (dirty.length === 0) return;
      try {
        await Promise.all(dirty.map(([p, d]) => platform.fs.writeText(project.root, p, d.content)));
        // Só marca como salvo se o conteúdo não mudou durante a escrita.
        const current = get().docs;
        const merged = { ...current };
        for (const [p, d] of dirty) {
          if (current[p]?.content === d.content) merged[p] = { content: d.content, dirty: false };
        }
        set({ docs: merged });
      } catch (err) {
        fail(err);
      }
    };
    // SyncTeX ausente ou corrompido não é erro de compilação: só desativa a sincronização.
    const loadSynctex = async (path: string | undefined): Promise<Synctex | null> => {
      if (!path) return null;
      try {
        return parseSynctexGz(await platform.fs.readBinaryAbsolute(path));
      } catch {
        return null;
      }
    };
    // Pedido de compilação feito durante outra compilação: roda uma vez ao terminar.
    let compileQueued = false;
    // Só a abertura de arquivo mais recente pode definir o arquivo ativo.
    let openRequest = 0;

    return {
      settings: loadSettings(),
      projects: [],
      project: null,
      tree: [],
      projectIndex: EMPTY_INDEX,
      mainFile: null,
      activePath: null,
      docs: {},
      engines: [],
      compileStatus: 'idle',
      compileActivity: null,
      result: null,
      entries: [],
      pdfData: null,
      synctex: null,
      pdfHighlight: null,
      jump: null,
      lastError: null,
      lastNotice: null,
      packages: INITIAL_PACKAGES,
      git: INITIAL_GIT,
      drive: INITIAL_DRIVE,
      vault: { ...INITIAL_VAULT, exists: vault.exists() },
      app: INITIAL_APP_ACCOUNT,
      review: INITIAL_REVIEW,
      collab: INITIAL_COLLAB,
      remote: INITIAL_REMOTE,
      overleafLive: INITIAL_OVERLEAF_LIVE,
      texInstallState: INITIAL_TEX_INSTALL,
      photo: INITIAL_PHOTO,
      tikz: INITIAL_TIKZ,
      trash: INITIAL_TRASH,
      platformKind: platform.kind,
      openExternal: async (url) => {
        if (!/^https?:\/\//i.test(url)) return;
        if (platform.openExternal) await platform.openExternal(url);
        else globalThis.open?.(url, '_blank', 'noopener,noreferrer');
      },
      openBrumare: async () => {
        if (platform.openBrumare && (await platform.openBrumare().catch(() => false))) return;
        await get().openExternal('https://brunohdmacedo.tech/brumare/');
      },
      installer: platform.installer,
      appUpdates: platform.updates,
      docsEpoch: 0,
      diskEpoch: 0,
      ...createFileActions(platform, set, get, fail, serial, writeDirty),
      ...createPackageActions(platform, set, get, fail),
      ...createExportActions(platform, set, get, fail, () => get().saveAll()),
      ...createGitActions(platform, set, get, fail),
      ...createDriveActions(platform, vault, set, get, fail),
      ...createAccountActions(platform, vault, set, get, fail),
      ...createAppAccountActions(platform, vault, set, get, fail),
      ...createHistoryActions(platform, set, get, fail),
      ...createReviewActions(platform, set, get, fail),
      ...createCollabActions(platform, set, get, fail),
      ...createRemoteActions(platform, set, get, fail),
      ...createOverleafLiveActions(platform, set, get),
      ...createTexInstallActions(platform, set, get, fail),
      ...createPhotoActions(platform, set, get, fail),
      ...createTikzActions(platform, set, get, fail),
      ...createTrashActions(platform, set, get, fail),
      ...createBrumareActions(platform, set, get, fail),

      projectOverview: async (root) => summarizeTree(await platform.fs.listTree(root)),

      updateSettings(patch, fromRemote = false) {
        const settings = { ...get().settings, ...patch };
        persistSettings(settings);
        set({ settings });
        // Preferência da conta mudou por ação do usuário: envia depois de uma pausa.
        if (!fromRemote && SYNCED_SETTINGS.some((k) => k in patch)) get().appScheduleSync();
      },

      async loadProjects() {
        try {
          set({ projects: await platform.fs.listProjects() });
        } catch (err) {
          fail(err);
        }
      },

      async importZip(name, zip) {
        try {
          const { skipped, ...project } = await platform.fs.importZip(name, zip);
          await get().loadProjects();
          await get().openProject(project);
          if (skipped?.length) {
            const list = skipped.slice(0, 5).join(', ') + (skipped.length > 5 ? ', …' : '');
            fail(new Error(`${skipped.length} item(ns) do ZIP ignorado(s): ${list}`));
          }
        } catch (err) {
          fail(err);
        }
      },

      async importDocx(name, docx) {
        try {
          const { zip, warnings } = docxToProjectZip(docx);
          await get().importZip(name, zip);
          if (warnings.length) {
            fail(new Error(`Word → LaTeX, revise: ${warnings.slice(0, 4).join(' ')}`));
          }
        } catch (err) {
          fail(err);
        }
      },

      async createProject(name, files) {
        try {
          const project = await platform.fs.createProject(name, files);
          await get().loadProjects();
          await get().openProject(project);
        } catch (err) {
          fail(err);
        }
      },

      async pickProjectFolder() {
        try {
          const project = await platform.fs.pickProjectFolder();
          if (project) await get().openProject(project);
        } catch (err) {
          fail(err);
        }
      },

      async openProject(project) {
        try {
          if (project.root !== get().project?.root) get().collabStop();
          await get().saveAll();
          compileQueued = false;
          const tree = await platform.fs.listTree(project.root);
          const mainFile = guessMainFile(tree);
          set({
            project,
            tree,
            mainFile,
            docs: {},
            activePath: null,
            result: null,
            entries: [],
            pdfData: null,
            synctex: null,
            pdfHighlight: null,
            compileStatus: 'idle',
            git: { ...INITIAL_GIT, hasCredentials: get().git.hasCredentials },
          });
          get().loadDrive();
          if (mainFile) await get().openFile(mainFile);
          if (mainFile && get().settings.autoCompile) void get().compile();
        } catch (err) {
          fail(err);
        }
      },

      async closeProject() {
        get().collabStop();
        await get().saveAll();
        compileQueued = false;
        set({
          project: null,
          tree: [],
          docs: {},
          activePath: null,
          pdfData: null,
          synctex: null,
          pdfHighlight: null,
          result: null,
          entries: [],
          git: { ...INITIAL_GIT, hasCredentials: get().git.hasCredentials },
        });
        get().loadDrive();
        void get().loadProjects();
      },

      async refreshTree() {
        const { project } = get();
        if (!project) return;
        try {
          set({ tree: await platform.fs.listTree(project.root) });
        } catch (err) {
          fail(err);
        }
      },

      async readProjectFile(path) {
        const { project } = get();
        if (!project) throw new Error('Nenhum projeto aberto.');
        return platform.fs.readBinaryAbsolute(absolutePath(project.root, path));
      },

      async ensureBrumare() {
        const { project, mainFile } = get();
        if (!project || !mainFile) return false;
        const listPaths = (): string[] => {
          const out: string[] = [];
          const walk = (nodes: FileNode[]) =>
            nodes.forEach((n) => (n.kind === 'dir' ? walk(n.children ?? []) : out.push(n.path)));
          walk(get().tree);
          return out;
        };
        try {
          // Projetos antigos: figuras/brumare/* → brumare/figure (imagens) e brumare/tex (.tex, com o caminho corrigido).
          const moves = planBrumareMigration(listPaths());
          for (const m of moves) {
            if (m.rewriteTex) {
              const text = await platform.fs.readText(project.root, m.from);
              await platform.fs.writeText(project.root, m.to, migrateBrumareTex(text));
              await platform.fs.remove(project.root, m.from);
            } else {
              await platform.fs.rename(project.root, m.from, m.to);
            }
          }
          if (moves.length) {
            await get().refreshTree();
            try {
              // pasta antiga vazia: remove (se ainda restar algo nela, o erro é ignorado)
              if (!listPaths().some((p) => p.startsWith(`${BRUMARE_LEGACY_DIR}/`)))
                await platform.fs.remove(project.root, BRUMARE_LEGACY_DIR);
            } catch {
              /* a pasta antiga fica, sem prejuízo */
            }
            await get().refreshTree();
          }
          // .tex enviado por um BrUMaRe antigo (aponta para figuras/brumare/): lê a imagem de brumare/figure.
          let fixedTex = 0;
          for (const path of listPaths().filter(
            (p) => p.startsWith(`${BRUMARE_TEX_DIR}/`) && /\.tex$/i.test(p),
          )) {
            const text = await platform.fs.readText(project.root, path);
            const fixed = migrateBrumareTex(text);
            if (fixed !== text) {
              await platform.fs.writeText(project.root, path, fixed);
              fixedTex += 1;
            }
          }
          const files = await Promise.all(
            listPaths()
              .filter((p) => /\.(tex|sty|cls)$/i.test(p))
              .slice(0, INDEX_FILE_LIMIT)
              .map(async (path) => ({
                path,
                content: await platform.fs.readText(project.root, path),
              })),
          );
          const changed = ensureBrumareDefinition(files, mainFile);
          for (const f of changed) await platform.fs.writeText(project.root, f.path, f.content);
          if (!changed.length && !moves.length && !fixedTex) return false;
          await get().reloadFromDisk();
          await get().refreshProjectIndex();
          set({
            lastNotice: [
              moves.length
                ? `BrUMaRe: ${moves.length} arquivo(s) de figuras/brumare movidos para brumare/figure e brumare/tex.`
                : '',
              fixedTex
                ? `BrUMaRe: caminho da imagem corrigido em ${fixedTex} arquivo(s) .tex.`
                : '',
              changed.length
                ? `\\brumare atualizado em ${changed.map((c) => c.path).join(', ')}: segue o .tex enviado pelo BrUMaRe.`
                : '',
            ]
              .filter(Boolean)
              .join(' '),
          });
          return true;
        } catch (err) {
          fail(err);
          return false;
        }
      },

      async refreshProjectIndex() {
        const { project, tree, docs } = get();
        if (!project) return;
        const paths: string[] = [];
        const walk = (nodes: FileNode[]) =>
          nodes.forEach((n) => (n.kind === 'dir' ? walk(n.children ?? []) : paths.push(n.path)));
        walk(tree);
        const texts = paths
          .filter((p) => /\.(tex|bib|sty|cls)$/i.test(p))
          .slice(0, INDEX_FILE_LIMIT);
        try {
          const files = await Promise.all(
            texts.map(async (path) => ({
              path,
              content: docs[path]?.content ?? (await platform.fs.readText(project.root, path)),
            })),
          );
          set({ projectIndex: buildProjectIndex(files, tree) });
        } catch (err) {
          fail(err);
        }
      },

      async openFile(path) {
        const { project, docs } = get();
        if (!project) return;
        const request = ++openRequest;
        if (docs[path] || !isTextFile(path)) {
          set({ activePath: path });
          return;
        }
        try {
          const content = await platform.fs.readText(project.root, path);
          if (request !== openRequest || get().project?.root !== project.root) return;
          set({ activePath: path, docs: { ...get().docs, [path]: { content, dirty: false } } });
        } catch (err) {
          fail(err);
        }
      },

      editActive(content) {
        const { activePath, docs } = get();
        if (!activePath) return;
        set({ docs: { ...docs, [activePath]: { content, dirty: true } } });
      },

      saveAll() {
        // Na fila: nunca cruza uma renomeação/exclusão (que regravaria o caminho antigo).
        return serial(writeDirty);
      },

      setMainFile(path) {
        set({ mainFile: path });
      },

      async detectEngines() {
        try {
          const engines = await platform.compiler.detectEngines();
          const engine = pickEngine(get().settings.engine, engines);
          set({ engines });
          if (engine !== get().settings.engine) get().updateSettings({ engine });
        } catch (err) {
          fail(err);
        }
      },

      async compile() {
        const { project, mainFile, compileStatus } = get();
        if (!project || !mainFile) return;
        if (compileStatus === 'running') {
          // Salva já (não perde digitação) e recompila quando a atual terminar.
          compileQueued = true;
          await get().saveAll();
          return;
        }
        // Marca como em andamento antes de qualquer await, para não entrar duas vezes.
        set({ compileStatus: 'running', compileActivity: null });
        const stillCurrent = () => get().project?.root === project.root;
        try {
          await get().saveAll();
          await get().ensureBrumare();
          void get().historyAutoSnapshot();
          const result = await platform.compiler.compile(
            {
              projectRoot: project.root,
              mainFile,
              engine: get().settings.engine,
              autoInstall: get().settings.autoInstall,
            },
            (p) => {
              if (!stillCurrent()) return;
              if (p.kind === 'download') set({ compileActivity: p.item });
              else if (p.kind === 'stage') set({ compileActivity: p.stage });
            },
          );
          const pdfData = result.pdfPath
            ? await platform.fs.readBinaryAbsolute(result.pdfPath)
            : get().pdfData;
          const synctex = result.pdfPath ? await loadSynctex(result.synctexPath) : get().synctex;
          if (!stillCurrent()) return; // o usuário trocou de projeto: descarta
          set({
            result,
            entries: parseLatexLog(result.log),
            pdfData,
            synctex,
            compileStatus: result.success ? 'success' : 'error',
            compileActivity: null,
          });
        } catch (err) {
          if (!stillCurrent()) return;
          set({ compileStatus: 'error', compileActivity: null });
          fail(err);
        } finally {
          // Se o projeto mudou, o estado já pertence a outro projeto: não mexe nele.
          if (stillCurrent() && get().compileStatus === 'running') {
            set({ compileStatus: 'idle', compileActivity: null });
          }
          if (compileQueued && stillCurrent()) {
            compileQueued = false;
            void get().compile();
          }
        }
      },

      syncToPdf(line) {
        const { synctex, project, activePath } = get();
        if (!synctex || !project || !activePath) return;
        const rects = forwardSearch(synctex, project.root, activePath, line);
        if (rects.length > 0) set({ pdfHighlight: { rects, nonce: Date.now() } });
      },

      async syncToSource(page, x, y) {
        const { synctex, project } = get();
        if (!synctex || !project) return;
        const hit = inverseSearch(synctex, project.root, page, x, y);
        if (hit) await get().jumpTo(hit.file, hit.line);
      },

      async jumpTo(path, line) {
        // Arquivos do sistema (ex.: babel.sty) não são navegáveis.
        if (!line || !isProjectFile(path)) return;
        const target = path ?? get().mainFile;
        if (!target) return;
        await get().openFile(target);
        set({ jump: { path: target, line, nonce: Date.now() } });
      },

      async applyFix(fix, entry) {
        const { project, mainFile, projectIndex } = get();
        if (!project) return;
        if (fix.kind === 'recompile') return get().compile();
        if (fix.kind === 'install') {
          if (await get().installPackage(fix.id)) await get().compile();
          return;
        }
        const own = entry.file && isProjectFile(entry.file) ? entry.file : undefined;
        const path =
          fix.kind === 'appendBib'
            ? (projectIndex.bibFiles[0] ?? 'references.bib')
            : (own ?? mainFile);
        if (!path) return;
        if (fix.kind === 'appendBib' && !projectIndex.bibFiles[0]) {
          await platform.fs.writeText(project.root, path, '');
          await get().refreshTree();
        }
        await get().openFile(path);
        const doc = get().docs[path];
        if (!doc) return;
        const next = applyTextFix(doc.content, fix, entry.line);
        if (next === null) {
          set({ lastNotice: 'Nada para corrigir automaticamente aqui; veja a dica.' });
          return;
        }
        set({ docs: { ...get().docs, [path]: { content: next, dirty: true } } });
        await get().saveAll();
        set({ lastNotice: `${fix.label}: aplicado em ${path}.` });
        await get().refreshProjectIndex();
        await get().compile();
      },

      clearError() {
        set({ lastError: null });
      },
      clearNotice() {
        set({ lastNotice: null });
      },

      async reloadFromDisk() {
        const { project } = get();
        if (!project) return;
        await get().refreshTree();
        const docs: Record<string, OpenDoc> = {};
        let textChanged = false;
        for (const [path, doc] of Object.entries(get().docs)) {
          if (doc.dirty) {
            docs[path] = doc;
            continue;
          }
          try {
            const content = await platform.fs.readText(project.root, path);
            if (content !== doc.content) textChanged = true;
            docs[path] = { content, dirty: false };
          } catch {
            textChanged = true; // O arquivo deixou de existir: fecha.
          }
        }
        const activePath = get().activePath;
        // Figura/PDF aberto não está em `docs`: continua aberto se o arquivo ainda existe na árvore.
        const inTree = (nodes: FileNode[]): boolean =>
          nodes.some((n) => (n.kind === 'dir' ? inTree(n.children ?? []) : n.path === activePath));
        set({
          docs,
          activePath: activePath && (docs[activePath] || inTree(get().tree)) ? activePath : null,
          docsEpoch: textChanged ? get().docsEpoch + 1 : get().docsEpoch,
          diskEpoch: get().diskEpoch + 1,
        });
      },
    };
  });
  // Mudanças fora do editor (restaurar versão, aceitar sugestão…) vão para os colegas, se houver sessão.
  store.subscribe((state, prev) => {
    if (state.docs !== prev.docs) collabPushDocs(state.docs);
  });
  return store;
}
