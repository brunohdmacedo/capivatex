import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { MemStore, MemoryKeyValue, StoreFs, StoreRawFs, type Platform } from 'capivatex-core';
import { git, hasGit, startGitServer, type TestGitServer } from '../../sync/src/testGitServer';
import { createAppStore } from './store';

const storage = new MemoryKeyValue();
const ID = '5f1c2b3a4d5e6f7a8b9c0d1e';
const TOKEN = 'segredo-overleaf';

beforeEach(() => {
  for (const [k] of [...storage.entries()]) storage.removeItem(k);
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

/**
 * Ponta a ponta do vínculo com o Overleaf: um servidor Git real que só aceita o usuário "git" com
 * o token como senha (como o Overleaf) responde no lugar de https://git.overleaf.com/<id>.
 */
describe.skipIf(!hasGit)('vincular ao Overleaf (servidor Git real)', () => {
  let server: TestGitServer;
  beforeAll(async () => {
    server = await startGitServer('git', TOKEN);
  });
  afterAll(() => server?.close());

  const auth = () => server.url.replace('http://', `http://git:${TOKEN}@`);
  /** Projeto "já existente" no Overleaf: um commit em master, sem relação com o local. */
  async function seedRemote(): Promise<void> {
    const work = mkdtempSync(join(tmpdir(), 'capivatex-ov-'));
    await git(work, 'init', '-b', 'master', 'w');
    const w = join(work, 'w');
    writeFileSync(join(w, 'main.tex'), 'conteudo do overleaf');
    const id = ['-c', 'user.name=Ov', '-c', 'user.email=ov@example.invalid'];
    await git(w, ...id, 'add', '.');
    await git(w, ...id, 'commit', '-m', 'Overleaf');
    await git(w, 'push', auth(), 'master');
  }

  function setup(files = [{ path: 'main.tex', content: 'meu artigo' }]) {
    const store = new MemStore();
    const platform: Platform = {
      kind: 'desktop',
      fs: new StoreFs(store),
      raw: new StoreRawFs(store),
      compiler: {
        detectEngines: async () => [],
        compile: async () => ({ success: false, log: '', durationMs: 0 }),
      },
      // git.overleaf.com/<id> -> servidor local
      httpFetch: (url, init) =>
        fetch(url.replace(`https://git.overleaf.com/${ID}`, server.url), init),
    };
    return { platform, files };
  }

  async function open(files?: { path: string; content: string }[]) {
    const { platform, files: f } = setup(files);
    const s = createAppStore(platform);
    const project = await platform.fs.createProject('Artigo', f);
    await s.getState().openProject(project);
    s.getState().updateSettings({ gitName: 'Eu', gitEmail: 'eu@example.invalid' });
    s.getState().setGitCredentials({ token: TOKEN }); // token digitado, sem usuário
    return s;
  }

  const clone = async () => {
    const work = mkdtempSync(join(tmpdir(), 'capivatex-ovc-'));
    await git(work, 'clone', '-b', 'master', auth(), 'c');
    return join(work, 'c');
  };

  test('projeto com conteúdo: sem substituir é recusado e nada muda; com substituir, o artigo chega', async () => {
    await seedRemote();
    const s = await open();
    expect(await s.getState().gitLinkOverleaf(ID, false)).toBe(false);
    expect(s.getState().lastError).toMatch(
      /\[local master .* remoto master [0-9a-f]{7}; substituir: não\]/,
    );
    expect(readFileSync(join(await clone(), 'main.tex'), 'utf8')).toBe('conteudo do overleaf');

    expect(await s.getState().gitLinkOverleaf(ID, true)).toBe(true);
    const c = await clone();
    expect(readFileSync(join(c, 'main.tex'), 'utf8')).toBe('meu artigo');
    expect(await git(c, 'log', '--format=%s')).toContain('Substitui pelo conteúdo do CapivaTeX');

    // Já vinculado: uma alteração nova vai como envio comum.
    await s.getState().openProject(s.getState().project!);
    await s.getState().gitLinkOverleaf(ID, false);
    expect(readFileSync(join(await clone(), 'main.tex'), 'utf8')).toBe('meu artigo');
  });

  test('token errado: acesso negado, sem mexer no remoto', async () => {
    const s = await open();
    s.getState().setGitCredentials({ token: 'errado' });
    expect(await s.getState().gitLinkOverleaf(ID, true)).toBe(false);
    expect(s.getState().lastError).toMatch(/Acesso negado|token/i);
  });

  test('projeto vazio no Overleaf (sem master): o primeiro envio cria o ramo', async () => {
    const vazio = await startGitServer('git', TOKEN);
    try {
      const real = server;
      server = vazio; // o httpFetch de setup() aponta para o servidor atual
      const s = await open();
      expect(await s.getState().gitLinkOverleaf(ID, false)).toBe(true);
      const work = mkdtempSync(join(tmpdir(), 'capivatex-ovv-'));
      await git(work, 'clone', '-b', 'master', auth(), 'c');
      expect(readFileSync(join(work, 'c', 'main.tex'), 'utf8')).toBe('meu artigo');
      server = real;
    } finally {
      await vazio.close();
    }
  });
});
