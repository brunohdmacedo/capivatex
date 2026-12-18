import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import {
  BusyTexRunner,
  LuaLatex,
  PdfLatex,
  XeLatex,
  type CompileResult as BusyTexResult,
  type FileInput,
} from 'texlyre-busytex';
import type {
  CompileProgress,
  CompileRequest,
  CompileResult,
  CompilerBackend,
  EngineId,
  EngineInfo,
  FileNode,
  ProjectFs,
} from 'capivatex-core';
import {
  TIERS,
  chooseTier,
  extrasFor,
  missingFiles,
  requiredFiles,
  upgradeFor,
  type BusyTexIndex,
  type Tier,
} from './deps';

export interface BusyTexOptions {
  fs: ProjectFs;
  /** URL da pasta com os assets (`pnpm fetch:busytex`), ex.: "/busytex". Mesma origem. */
  basePath: string;
}

/** Pasta de saída dentro do projeto (oculta na árvore), como no desktop. */
const BUILD_DIR = '.capivatex/build';
/** Pasta onde o BusyTeX monta o projeto; aparece nos caminhos do SyncTeX. */
const ENGINE_PROJECT_DIR = '/home/web_user/project_dir/';
/** Tentativas com um conjunto maior quando falta um arquivo que só ele tem. */
const MAX_UPGRADES = 2;

const TEXT_EXT = /\.(tex|ltx|sty|cls|bib|bst|bbx|cbx|def|cfg|clo|fd|dtx|ins|txt|md)$/i;
const SOURCE_EXT = /\.(tex|ltx|sty|cls)$/i;

const ENGINES: { id: EngineId; label: string }[] = [
  { id: 'pdflatex', label: 'pdfLaTeX (navegador)' },
  { id: 'xelatex', label: 'XeLaTeX (navegador)' },
  { id: 'lualatex', label: 'LuaLaTeX (navegador)' },
];

const MB = 1024 * 1024;

function flatten(nodes: FileNode[]): string[] {
  return nodes.flatMap((n) => (n.kind === 'dir' ? flatten(n.children ?? []) : [n.path]));
}

/** Caminhos do SyncTeX ficam relativos ao projeto, como no desktop. */
export function relativizeSynctex(gz: Uint8Array): Uint8Array {
  const text = strFromU8(gunzipSync(gz));
  const fixed = text.replace(
    new RegExp(`^(Input:\\d+:)${ENGINE_PROJECT_DIR.replaceAll('/', '\\/')}(?:\\.\\/)?`, 'gm'),
    '$1',
  );
  return gzipSync(strToU8(fixed));
}

/** Etapas além do motor (BibTeX, Biber, makeindex) cuja saída o log principal não traz. */
const AUX_TOOL = /^(bibtex|biber|makeindex)/;

/** Log do TeX seguido da saída das ferramentas auxiliares, para diagnosticar bibliografias. */
export function withToolLogs(result: Pick<BusyTexResult, 'log' | 'logs'>): string {
  const extra = (result.logs ?? [])
    .filter((entry) => AUX_TOOL.test(entry.cmd.trim()))
    .map((entry) => {
      const output = [entry.stdout, entry.stderr, entry.log].filter((t) => t?.trim()).join('\n');
      return `\n$ ${entry.cmd} (código ${entry.exit_code})\n${output.trim()}`;
    });
  return extra.length ? `${result.log}\n${extra.join('\n')}\n` : result.log;
}

interface ActiveRunner {
  tier: Tier;
  runner: BusyTexRunner;
}

/**
 * Compilação no navegador com o TeX Live 2026 em WebAssembly (texlyre-busytex), offline depois
 * do primeiro download. Baixa só o menor conjunto de pacotes que o projeto precisa.
 */
export class BusyTexCompiler implements CompilerBackend {
  private index: Promise<BusyTexIndex> | null = null;
  private active: ActiveRunner | null = null;
  private readonly extras = new Map<string, Promise<Uint8Array>>();
  /** Destino do progresso de download da compilação em andamento. */
  private progress: ((p: CompileProgress) => void) | undefined;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: BusyTexOptions) {}

  private get base(): string {
    return this.options.basePath.replace(/\/$/, '');
  }

  /** Assets do motor ficam numa pasta por versão: o cache nunca mistura versões. */
  private assetBase(index: BusyTexIndex): string {
    return `${this.base}/${encodeURIComponent(index.version)}`;
  }

  async detectEngines(): Promise<EngineInfo[]> {
    const available = typeof WebAssembly === 'object' && typeof Worker !== 'undefined';
    return ENGINES.map((e) => ({ ...e, source: 'wasm', available }));
  }

  private loadIndex(): Promise<BusyTexIndex> {
    this.index ??= fetch(`${this.base}/capivatex-index.json`).then(async (res) => {
      if (!res.ok) {
        this.index = null;
        throw new Error(
          'Motor LaTeX do navegador não encontrado. Rode "pnpm fetch:busytex" antes de iniciar o app.',
        );
      }
      return (await res.json()) as BusyTexIndex;
    });
    // Falha de rede passageira não pode ficar guardada até recarregar a página.
    this.index.catch(() => {
      this.index = null;
    });
    return this.index;
  }

  private extra(index: BusyTexIndex, name: string): Promise<Uint8Array> {
    let pending = this.extras.get(name);
    if (!pending) {
      pending = fetch(`${this.assetBase(index)}/extras/${encodeURIComponent(name)}`).then(
        async (res) => {
          if (!res.ok) throw new Error(`Arquivo complementar indisponível: ${name}`);
          return new Uint8Array(await res.arrayBuffer());
        },
      );
      pending.catch(() => this.extras.delete(name));
      this.extras.set(name, pending);
    }
    return pending;
  }

  /** Conjunto do motor carregado agora (o pedido pode ser menor: o motor não desce de conjunto). */
  private effectiveTier(tier: Tier): Tier {
    const current = this.active?.tier;
    return current && TIERS.indexOf(current) > TIERS.indexOf(tier) ? current : tier;
  }

  /** Motor carregado com `tier` (ou maior); troca de motor só para subir de conjunto. */
  private async runnerFor(tier: Tier, index: BusyTexIndex): Promise<BusyTexRunner> {
    const current = this.active;
    if (current && TIERS.indexOf(current.tier) >= TIERS.indexOf(tier)) return current.runner;
    const data = `${this.assetBase(index)}/texlive-${tier}.js`;
    const size = Math.round(((index.sizes[tier] ?? 0) + (index.sizes.engine ?? 0)) / MB);
    this.progress?.({ kind: 'stage', stage: `Preparando o TeX Live (${tier}, até ${size} MB)…` });
    const runner = new BusyTexRunner({
      busytexBasePath: this.assetBase(index),
      preloadDataPackages: [data],
      // Só o conjunto escolhido: sem isso, um pacote desconhecido faria o motor baixar todos.
      catalogDataPackages: [data],
      onDownloadProgress: ({ percent }) =>
        this.progress?.({ kind: 'download', item: `TeX Live (${tier}): ${percent}%` }),
    });
    try {
      await runner.initialize(true);
    } catch (err) {
      // O motor anterior continua valendo (ex.: sem rede para o conjunto maior).
      runner.terminate();
      throw err;
    }
    current?.runner.terminate();
    this.active = { tier, runner };
    return runner;
  }

  private async readProject(root: string): Promise<FileInput[]> {
    const paths = flatten(await this.options.fs.listTree(root));
    const decoder = new TextDecoder();
    return Promise.all(
      paths.map(async (path) => {
        const bytes = await this.options.fs.readBinaryAbsolute(`${root}/${path}`);
        return { path, content: TEXT_EXT.test(path) ? decoder.decode(bytes) : bytes };
      }),
    );
  }

  /** Uma compilação por vez: elas dividem o motor, e uma troca de conjunto o encerra. */
  compile(req: CompileRequest, onProgress?: (p: CompileProgress) => void): Promise<CompileResult> {
    const run = this.queue.then(() => this.compileNow(req, onProgress));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async compileNow(
    req: CompileRequest,
    onProgress?: (p: CompileProgress) => void,
  ): Promise<CompileResult> {
    const started = performance.now();
    const tool = { pdflatex: PdfLatex, xelatex: XeLatex, lualatex: LuaLatex }[
      req.engine as Exclude<EngineId, 'tectonic'>
    ];
    if (!tool)
      throw new Error('O Tectonic não roda no navegador; escolha pdfLaTeX, XeLaTeX ou LuaLaTeX.');
    this.progress = onProgress;
    try {
      const index = await this.loadIndex();
      const files = await this.readProject(req.projectRoot);
      const main = files.find((f) => f.path === req.mainFile);
      if (!main || typeof main.content !== 'string') {
        throw new Error(`Arquivo principal não encontrado: ${req.mainFile}`);
      }
      const paths = files.map((f) => f.path);
      const sources = files
        .filter((f) => SOURCE_EXT.test(f.path) && typeof f.content === 'string')
        .map((f) => f.content as string);
      const required = requiredFiles(sources);
      const loadedGroups = new Set(extrasFor(required, index, paths));
      const loadExtras = (groups: Set<string>) =>
        Promise.all(
          [...groups]
            .flatMap((group) => index.extras[group] ?? [])
            .map(async (name) => ({ path: name, content: await this.extra(index, name) })),
        );
      const extras = await loadExtras(loadedGroups);
      const options = {
        input: main.content,
        mainTexPath: req.mainFile,
        additionalFiles: [...files.filter((f) => f !== main), ...extras],
        makeindex: sources.some((s) => /\\makeindex\b/.test(s)),
      };

      let tier = this.effectiveTier(chooseTier(required, index, paths));
      let result = await new tool(await this.runnerFor(tier, index)).compile(options);
      for (let attempt = 0; attempt < MAX_UPGRADES && !result.success; attempt++) {
        const missing = missingFiles(result.log);
        // Pacote complementar pedido indiretamente (ex.: \\input de um .tex fora da análise).
        const lateGroups = extrasFor(missing, index, paths).filter((g) => !loadedGroups.has(g));
        if (lateGroups.length > 0) {
          for (const g of lateGroups) loadedGroups.add(g);
          options.additionalFiles = [
            ...options.additionalFiles,
            ...(await loadExtras(new Set(lateGroups))),
          ];
          result = await new tool(await this.runnerFor(tier, index)).compile(options);
          continue;
        }
        const upgrade = upgradeFor(missing, index, tier);
        if (!upgrade) break;
        let runner: BusyTexRunner;
        try {
          runner = await this.runnerFor(upgrade, index);
        } catch (err) {
          // Sem o conjunto maior (ex.: offline), mostra o log real em vez do erro de rede.
          const reason = err instanceof Error ? err.message : String(err);
          result = {
            ...result,
            log: `${result.log}\n\n[CapivaTeX] Não foi possível carregar o conjunto "${upgrade}" do TeX Live: ${reason}\n`,
          };
          break;
        }
        tier = upgrade;
        onProgress?.({ kind: 'stage', stage: `${req.engine} (navegador, ${tier})` });
        result = await new tool(runner).compile(options);
      }
      return await this.finish(req, result, started);
    } finally {
      this.progress = undefined;
    }
  }

  private async finish(
    req: CompileRequest,
    result: BusyTexResult,
    started: number,
  ): Promise<CompileResult> {
    const fs = this.options.fs;
    const stem = req.mainFile.slice(req.mainFile.lastIndexOf('/') + 1).replace(/\.tex$/i, '');
    const out = (ext: string) => `${BUILD_DIR}/${stem}${ext}`;
    let pdfPath: string | undefined;
    let synctexPath: string | undefined;
    if (result.pdf && result.pdf.length > 0) {
      await fs.writeBinary(req.projectRoot, out('.pdf'), result.pdf, true);
      pdfPath = `${req.projectRoot}/${out('.pdf')}`;
    }
    if (result.synctex && result.synctex.length > 0) {
      await fs.writeBinary(
        req.projectRoot,
        out('.synctex.gz'),
        relativizeSynctex(result.synctex),
        true,
      );
      synctexPath = `${req.projectRoot}/${out('.synctex.gz')}`;
    }
    return {
      success: result.success && !!pdfPath,
      pdfPath,
      synctexPath,
      log: withToolLogs(result),
      exitCode: result.exitCode,
      durationMs: Math.round(performance.now() - started),
    };
  }
}
