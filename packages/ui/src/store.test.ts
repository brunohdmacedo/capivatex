import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  MemoryFs,
  type CompileResult,
  type Platform,
  type ProjectFs,
  type ProjectSummary,
} from 'capivatex-core';
import { createAppStore } from './store';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (v: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

const okResult = (pdfPath: string): CompileResult => ({
  success: true,
  pdfPath,
  log: '',
  durationMs: 1,
});

/** Plataforma falsa: cada compilação fica pendente até o teste resolvê-la. */
function fakePlatform() {
  const files: Record<string, string> = { 'main.tex': 'x', 'b.tex': 'b' };
  const writes: Array<[string, string]> = [];
  const compiles: Array<{ root: string; done: Deferred<CompileResult> }> = [];
  const reads: Record<string, Deferred<string>> = {};
  const platform: Platform = {
    kind: 'desktop',
    // Métodos sobrescritos sobre o MemoryFs: leituras controláveis e escritas registradas.
    fs: Object.assign(new MemoryFs(), {
      listProjects: async () => [],
      createProject: async (name) => ({ name, root: name }),
      pickProjectFolder: async () => null,
      listTree: async () => [{ name: 'main.tex', path: 'main.tex', kind: 'file' }],
      readText: (_root, path) => reads[path]?.promise ?? Promise.resolve(files[path] ?? ''),
      writeText: async (_root, path, content) => {
        writes.push([path, content]);
      },
      readBinaryAbsolute: async (p) =>
        p.endsWith('.synctex.gz')
          ? new Uint8Array(readFileSync(SYNCTEX_FIXTURE))
          : new TextEncoder().encode(p),
    } satisfies Partial<ProjectFs>),
    compiler: {
      detectEngines: async () => [],
      compile: (req) => {
        const done = deferred<CompileResult>();
        compiles.push({ root: req.projectRoot, done });
        return done.promise;
      },
    },
  };
  return { platform, writes, compiles, reads };
}

const SYNCTEX_FIXTURE = new URL('../../core/src/__fixtures__/sample.synctex.gz', import.meta.url);

const A: ProjectSummary = { name: 'A', root: 'A' };
const B: ProjectSummary = { name: 'B', root: 'B' };

async function openWithoutAutoCompile(store: ReturnType<typeof createAppStore>, p: ProjectSummary) {
  store.getState().updateSettings({ autoCompile: false });
  await store.getState().openProject(p);
}

describe('compile concurrency', () => {
  test('a compile requested while one runs saves now and runs exactly once afterwards', async () => {
    const fake = fakePlatform();
    const store = createAppStore(fake.platform);
    await openWithoutAutoCompile(store, A);

    void store.getState().compile();
    store.getState().editActive('edited during compile');
    await store.getState().compile();
    await store.getState().compile();

    expect(fake.compiles).toHaveLength(1);
    expect(fake.writes).toContainEqual(['main.tex', 'edited during compile']);
    expect(store.getState().docs['main.tex'].dirty).toBe(false);

    fake.compiles[0].done.resolve(okResult('a1.pdf'));
    await flush();
    expect(fake.compiles).toHaveLength(2); // a fila rodou uma única vez
    fake.compiles[1].done.resolve(okResult('a2.pdf'));
    await flush();
    expect(store.getState().compileStatus).toBe('success');
  });

  test('two synchronous compile calls only start one compilation', async () => {
    const fake = fakePlatform();
    const store = createAppStore(fake.platform);
    await openWithoutAutoCompile(store, A);
    void store.getState().compile();
    void store.getState().compile();
    await flush();
    expect(fake.compiles).toHaveLength(1);
    expect(store.getState().lastError).toBeNull();
  });

  test('a result arriving after switching projects is discarded', async () => {
    const fake = fakePlatform();
    const store = createAppStore(fake.platform);
    await openWithoutAutoCompile(store, A);
    void store.getState().compile();
    await flush();

    await store.getState().openProject(B);
    fake.compiles[0].done.resolve(okResult('from-A.pdf'));
    await flush();

    expect(store.getState().project?.root).toBe('B');
    expect(store.getState().pdfData).toBeNull();
    expect(store.getState().compileStatus).toBe('idle');
  });
});

describe('project lifecycle', () => {
  test('closing a project flushes unsaved edits', async () => {
    const fake = fakePlatform();
    const store = createAppStore(fake.platform);
    await openWithoutAutoCompile(store, A);
    store.getState().editActive('unsaved');
    await store.getState().closeProject();
    expect(fake.writes).toContainEqual(['main.tex', 'unsaved']);
    expect(store.getState().project).toBeNull();
  });

  test('only the most recent openFile wins when reads resolve out of order', async () => {
    const fake = fakePlatform();
    const store = createAppStore(fake.platform);
    await openWithoutAutoCompile(store, A);
    fake.reads['b.tex'] = deferred();
    fake.reads['c.tex'] = deferred();
    const first = store.getState().openFile('b.tex');
    const second = store.getState().openFile('c.tex');
    fake.reads['c.tex'].resolve('c');
    await second;
    fake.reads['b.tex'].resolve('b');
    await first;
    expect(store.getState().activePath).toBe('c.tex');
  });
});

describe('SyncTeX', () => {
  async function compiled() {
    const fake = fakePlatform();
    const store = createAppStore(fake.platform);
    await openWithoutAutoCompile(store, A);
    const run = store.getState().compile();
    await flush();
    fake.compiles[0].done.resolve({ ...okResult('main.pdf'), synctexPath: 'out/main.synctex.gz' });
    await run;
    return store;
  }

  test('compiling loads SyncTeX data and forward search highlights the PDF', async () => {
    const store = await compiled();
    expect(store.getState().synctex).not.toBeNull();
    store.getState().syncToPdf(39); // \section{Tabela}
    const hl = store.getState().pdfHighlight;
    expect(hl?.rects[0].page).toBe(1);
  });

  test('inverse search from the forward rectangle jumps back to the same line', async () => {
    const store = await compiled();
    store.getState().syncToPdf(53);
    const [r] = store.getState().pdfHighlight!.rects;
    await store.getState().syncToSource(r.page, r.x + r.width / 2, r.y + r.height / 2);
    expect(store.getState().jump).toMatchObject({ path: 'main.tex', line: 53 });
  });

  test('a missing or corrupt SyncTeX file disables sync without an error', async () => {
    const fake = fakePlatform();
    const store = createAppStore(fake.platform);
    await openWithoutAutoCompile(store, A);
    const run = store.getState().compile();
    await flush();
    fake.compiles[0].done.resolve({ ...okResult('main.pdf'), synctexPath: 'bad.gz' });
    await run;
    expect(store.getState().synctex).toBeNull();
    expect(store.getState().lastError).toBeNull();
    store.getState().syncToPdf(1);
    expect(store.getState().pdfHighlight).toBeNull();
  });
});

describe('reloadFromDisk (figura substituída pelo BrUMaRe)', () => {
  const withImage = [
    { name: 'main.tex', path: 'main.tex', kind: 'file' as const },
    {
      name: 'brumare',
      path: 'brumare',
      kind: 'dir' as const,
      children: [
        {
          name: 'figure',
          path: 'brumare/figure',
          kind: 'dir' as const,
          children: [{ name: 'a.png', path: 'brumare/figure/a.png', kind: 'file' as const }],
        },
      ],
    },
  ];

  test('mantém a figura aberta, sobe diskEpoch e não remonta o editor se o texto não mudou', async () => {
    const fake = fakePlatform();
    fake.platform.fs.listTree = async () => withImage;
    const store = createAppStore(fake.platform);
    await openWithoutAutoCompile(store, A);
    store.setState({ activePath: 'brumare/figure/a.png' });
    const { docsEpoch, diskEpoch } = store.getState();
    await store.getState().reloadFromDisk();
    expect(store.getState().activePath).toBe('brumare/figure/a.png');
    expect(store.getState().diskEpoch).toBe(diskEpoch + 1);
    expect(store.getState().docsEpoch).toBe(docsEpoch);
  });

  test('fecha a figura se o arquivo deixou de existir', async () => {
    const fake = fakePlatform();
    const store = createAppStore(fake.platform);
    await openWithoutAutoCompile(store, A);
    store.setState({ activePath: 'brumare/figure/a.png' });
    await store.getState().reloadFromDisk();
    expect(store.getState().activePath).toBeNull();
  });
});
