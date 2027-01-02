import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemStore, StoreFs, StoreRawFs } from 'capivatex-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { describeGitError, GitRepo } from './git';
import { httpClient } from './gitHttp';
import { git, hasGit, startGitServer, type TestGitServer } from './testGitServer';

const author = { name: 'Teste', email: 'teste@example.invalid' };
const bytes = (s: string) => new TextEncoder().encode(s);
const text = (b: Uint8Array) => new TextDecoder().decode(b);

async function project(files = [{ path: 'main.tex', content: 'v1' }], allowInsecureRemote = false) {
  const store = new MemStore();
  const fs = new StoreFs(store);
  await fs.createProject('P', files);
  const raw = new StoreRawFs(store);
  const repo = new GitRepo({ raw, http: httpClient(fetch), allowInsecureRemote }, 'P');
  return { fs, raw, repo };
}

describe('GitRepo (local)', () => {
  test('clone refuses unsafe remotes before sending the token', async () => {
    const { repo } = await project([]);
    await expect(repo.clone('http://evil.example/x.git', { token: 't' })).rejects.toThrow(/HTTPS/);
    await expect(repo.clone('https://u:p@evil.example/x.git', { token: 't' })).rejects.toThrow(
      /token/,
    );
  });

  test('init, status, commit, log, history and restore', async () => {
    const { fs, repo } = await project();
    expect(await repo.isRepo()).toBe(false);
    await repo.init();
    expect(await repo.isRepo()).toBe(true);
    // O repositório e a pasta interna ficam fora da árvore e do Git.
    expect((await fs.listTree('P')).map((n) => n.path)).toEqual(['main.tex']);
    expect(await repo.status()).toEqual([{ path: 'main.tex', change: 'added' }]);

    const first = await repo.commitAll('Primeira', author);
    expect(first).toMatch(/^[0-9a-f]{40}$/);
    expect(await repo.status()).toEqual([]);
    expect(await repo.commitAll('nada', author)).toBeNull();

    await fs.writeText('P', 'main.tex', 'v2');
    await fs.createFile('P', 'cap.tex');
    expect(await repo.status()).toEqual([
      { path: 'cap.tex', change: 'added' },
      { path: 'main.tex', change: 'modified' },
    ]);
    await repo.commitAll('Segunda', author);
    await fs.remove('P', 'cap.tex');
    expect(await repo.status()).toEqual([{ path: 'cap.tex', change: 'deleted' }]);
    await repo.commitAll('Terceira', author);

    const log = await repo.log();
    expect(log.map((c) => c.message)).toEqual(['Terceira', 'Segunda', 'Primeira']);
    expect(await repo.filesChangedIn(log[1]!.oid)).toEqual(['cap.tex', 'main.tex']);

    await repo.restoreFile(first!, 'main.tex');
    expect(await fs.readText('P', 'main.tex')).toBe('v1');
  });

  test('init keeps .capivatex out of the system git too', async () => {
    const { raw, repo } = await project();
    await repo.init();
    const exclude = new TextDecoder().decode(await raw.read('P', '.git/info/exclude'));
    expect(exclude.split('\n')).toContain('.capivatex/');
    await repo.init();
    expect(
      new TextDecoder().decode(await raw.read('P', '.git/info/exclude')).match(/\.capivatex\//g),
    ).toHaveLength(1);
  });

  test('never sends the token to an unsafe remote read from .git/config', async () => {
    const { raw, repo } = await project();
    await repo.init();
    const config = (url: string) =>
      raw.write('P', '.git/config', bytes(`[remote "origin"]\n\turl = ${url}\n`));
    await config('http://evil.example/x.git');
    await expect(repo.push({ token: 't' })).rejects.toThrow(/HTTPS/);
    await config('https://user:secret@evil.example/x.git');
    await expect(repo.pull({ token: 't' }, author)).rejects.toThrow(/token/);
    await expect(repo.setRemoteUrl('https://a:b@h.example/r.git')).rejects.toThrow(/token/);
  });

  test('useMasterBranch: o ramo do Overleaf, com ou sem commits', async () => {
    const { repo } = await project();
    await repo.init();
    await repo.useMasterBranch(); // sem commits: só aponta o HEAD
    expect(await repo.branch()).toBe('master');
    await repo.commitAll('Primeira', author);
    expect(await repo.log()).toHaveLength(1);

    const other = await project();
    await other.repo.init();
    await other.repo.commitAll('Primeira', author); // commit em main
    expect(await other.repo.branch()).toBe('main');
    await other.repo.useMasterBranch(); // com commits: renomeia e mantém o histórico
    expect(await other.repo.branch()).toBe('master');
    expect((await other.repo.log()).map((c) => c.message)).toEqual(['Primeira']);
  });

  test('only HTTPS remotes are accepted', async () => {
    const { repo } = await project();
    await repo.init();
    await expect(repo.setRemoteUrl('git@github.com:a/b.git')).rejects.toThrow(/HTTPS/);
    await repo.setRemoteUrl('https://example.invalid/a.git');
    expect(await repo.remoteUrl()).toBe('https://example.invalid/a.git');
  });
});

describe.skipIf(!hasGit)('GitRepo (servidor git http-backend)', () => {
  let server: TestGitServer;
  const credentials = { username: 'u', token: 'segredo' };

  beforeAll(async () => {
    server = await startGitServer(credentials.username, credentials.token);
  });
  afterAll(() => server?.close());

  // O servidor de teste é http://127.0.0.1; o app só aceita HTTPS, então o remoto é
  // gravado direto pelo git aqui.
  const addRemote = (raw: StoreRawFs) =>
    raw.write(
      'P',
      '.git/config',
      new TextEncoder().encode(
        `[core]\n\trepositoryformatversion = 0\n\tbare = false\n[remote "origin"]\n\turl = ${server.url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`,
      ),
    );

  test('clone into an empty project downloads the files and keeps the remote', async () => {
    // Servidor próprio: não mexe no repositório que os outros testes compartilham.
    const own = await startGitServer(credentials.username, credentials.token);
    try {
      const seed = await project([{ path: 'main.tex', content: 'clonado' }], true);
      await seed.repo.init();
      await seed.raw.write(
        'P',
        '.git/config',
        new TextEncoder().encode(
          `[core]\n\trepositoryformatversion = 0\n\tbare = false\n[remote "origin"]\n\turl = ${own.url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`,
        ),
      );
      await seed.repo.commitAll('Para clonar', author);
      await seed.repo.push(credentials);

      const empty = await project([], true);
      await expect(
        empty.repo.clone(own.url, { ...credentials, token: 'errado' }),
      ).rejects.toThrow();
      await empty.repo.clone(own.url, credentials);
      expect(await empty.fs.readText('P', 'main.tex')).toBe('clonado');
      expect(await empty.repo.isRepo()).toBe(true);
      expect(await empty.repo.remoteUrl()).toBe(own.url);
      expect((await empty.repo.log())[0]?.message).toContain('Para clonar');
    } finally {
      await own.close();
    }
  });

  test('push, external commit, pull; wrong token and rejected push', async () => {
    const { fs, raw, repo } = await project([{ path: 'main.tex', content: 'v1' }], true);
    await repo.init();
    await addRemote(raw);
    await repo.commitAll('Inicial', author);
    await expect(repo.push({ ...credentials, token: 'errado' })).rejects.toSatisfy((e) =>
      /token/.test(describeGitError(e)),
    );
    await repo.push(credentials);

    // Outra pessoa clona, altera e envia com o git de verdade.
    const work = mkdtempSync(join(tmpdir(), 'capivatex-clone-'));
    const authed = server.url.replace('http://', `http://u:segredo@`);
    await git(work, 'clone', authed, 'c');
    const clone = join(work, 'c');
    expect(readFileSync(join(clone, 'main.tex'), 'utf8')).toBe('v1');
    writeFileSync(join(clone, 'refs.bib'), '@book{x,title={X}}');
    await git(clone, '-c', 'user.name=Outro', '-c', 'user.email=o@example.invalid', 'add', '.');
    await git(
      clone,
      '-c',
      'user.name=Outro',
      '-c',
      'user.email=o@example.invalid',
      'commit',
      '-m',
      'Bib',
    );
    await git(clone, 'push', 'origin', 'main');

    // Local tem commit novo também: o push é recusado até puxar.
    await fs.writeText('P', 'main.tex', 'v2');
    await repo.commitAll('Local', author);
    await expect(repo.push(credentials)).rejects.toSatisfy((e) =>
      /Puxe|pull|recus/i.test(describeGitError(e)),
    );

    await fs.writeText('P', 'main.tex', 'v3');
    await expect(repo.pull(credentials, author)).rejects.toThrow(/commit/);
    await fs.writeText('P', 'main.tex', 'v2');

    await repo.pull(credentials, author);
    expect(await fs.readText('P', 'refs.bib')).toBe('@book{x,title={X}}');
    expect(await fs.readText('P', 'main.tex')).toBe('v2');
    expect(await repo.status()).toEqual([]);
    await repo.push(credentials);

    await git(clone, 'pull', 'origin', 'main');
    expect(readFileSync(join(clone, 'main.tex'), 'utf8')).toBe('v2');
    expect(await git(clone, 'log', '--format=%s', '-1')).toMatch(/Mescla/);
  });

  test('push with replace puts the local content on top of unrelated remote history; without it, refuses', async () => {
    const own = await startGitServer(credentials.username, credentials.token);
    try {
      const addOwn = (raw: StoreRawFs) =>
        raw.write(
          'P',
          '.git/config',
          new TextEncoder().encode(
            `[core]\n\trepositoryformatversion = 0\n\tbare = false\n[remote "origin"]\n\turl = ${own.url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`,
          ),
        );
      const a = await project([{ path: 'a.tex', content: 'A' }], true);
      await a.repo.init();
      await addOwn(a.raw);
      await a.repo.commitAll('A', author);
      await a.repo.push(credentials);

      // Outro projeto local, com histórico sem relação: o envio comum é recusado.
      const b = await project([{ path: 'b.tex', content: 'B' }], true);
      await b.repo.init();
      await addOwn(b.raw);
      await b.repo.commitAll('B', author);
      await expect(b.repo.push(credentials)).rejects.toSatisfy((e) =>
        /Puxe|pull|recus/i.test(describeGitError(e)),
      );
      await b.repo.push(credentials, { replace: true });

      const work = mkdtempSync(join(tmpdir(), 'capivatex-force-'));
      await git(work, 'clone', own.url.replace('http://', 'http://u:segredo@'), 'c');
      expect(readFileSync(join(work, 'c', 'b.tex'), 'utf8')).toBe('B');
    } finally {
      await own.close();
    }
  });

  test('remoto vazio (projeto novo): puxar não falha e substituir/enviar cria o ramo', async () => {
    const own = await startGitServer(credentials.username, credentials.token);
    try {
      const { raw, repo } = await project([{ path: 'n.tex', content: 'N' }], true);
      await repo.init();
      await raw.write(
        'P',
        '.git/config',
        new TextEncoder().encode(
          `[core]\n\trepositoryformatversion = 0\n\tbare = false\n[remote "origin"]\n\turl = ${own.url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`,
        ),
      );
      await repo.commitAll('N', author);
      await repo.pull(credentials, author); // não pode lançar "Could not find"
      await repo.push(credentials, { replace: true });
      const work = mkdtempSync(join(tmpdir(), 'capivatex-vazio-'));
      await git(work, 'clone', own.url.replace('http://', 'http://u:segredo@'), 'c');
      expect(readFileSync(join(work, 'c', 'n.tex'), 'utf8')).toBe('N');
    } finally {
      await own.close();
    }
  });

  test('pulling into a project without commits downloads the remote', async () => {
    const { fs, raw, repo } = await project([{ path: 'outro.tex', content: 'x' }], true);
    await repo.init();
    await addRemote(raw);
    await repo.pull(credentials, author);
    expect(text(await raw.read('P', 'refs.bib'))).toContain('@book');
    expect(await fs.readText('P', 'outro.tex')).toBe('x');
    expect((await repo.log()).length).toBeGreaterThan(1);
  });
});
