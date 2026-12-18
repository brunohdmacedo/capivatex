import { MemStore, StoreFs } from 'capivatex-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { DriveClient } from './driveClient';
import { conflictName, syncWithDrive, type DriveSyncState } from './driveSync';
import { startFakeDrive } from './testDriveServer';

describe('conflictName', () => {
  test('keeps folder and extension, and avoids collisions', () => {
    expect(conflictName('cap/a.tex', new Set())).toBe('cap/a (conflito Drive).tex');
    expect(conflictName('a.tex', new Set(['a (conflito Drive).tex']))).toBe(
      'a (conflito Drive 2).tex',
    );
    expect(conflictName('Makefile', new Set())).toBe('Makefile (conflito Drive)');
    expect(conflictName('d.x/arq', new Set())).toBe('d.x/arq (conflito Drive)');
  });
});

describe('syncWithDrive (servidor Drive de teste)', () => {
  let drive: Awaited<ReturnType<typeof startFakeDrive>>;
  beforeAll(async () => {
    drive = await startFakeDrive('tok');
  });
  afterAll(() => drive.close());

  const client = () => new DriveClient(fetch, async () => 'tok', drive.endpoints);
  const text = (b: Uint8Array) => new TextDecoder().decode(b);

  test('full cycle: upload, download, edits, deletions and conflicts', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('P', [
      { path: 'main.tex', content: 'm1' },
      { path: 'cap/intro.tex', content: 'i1' },
    ]);
    const sync = async (state: DriveSyncState | null) =>
      syncWithDrive({ drive: client(), fs, root: 'P', projectName: 'Meu Projeto', state });

    // 1) Primeira vez: tudo sobe, com subpasta.
    let { state, report } = await sync(null);
    expect(report.uploaded.sort()).toEqual(['cap/intro.tex', 'main.tex']);
    const folder = drive.find('Meu Projeto')!;
    expect(drive.find('cap')?.parents).toEqual([folder.id]);
    expect(text(drive.find('intro.tex')!.data)).toBe('i1');

    // 2) Sem mudanças: nada acontece.
    ({ state, report } = await sync(state));
    expect(report).toMatchObject({ uploaded: [], downloaded: [], conflicts: [] });

    // 3) Edição local sobe; edição no Drive desce; arquivo novo no Drive desce.
    await fs.writeText('P', 'main.tex', 'm2');
    drive.setContent(drive.find('intro.tex')!.id, 'i2');
    ({ state, report } = await sync(state));
    expect(report.uploaded).toEqual(['main.tex']);
    expect(report.downloaded).toEqual(['cap/intro.tex']);
    expect(await fs.readText('P', 'cap/intro.tex')).toBe('i2');
    expect(text(drive.find('main.tex')!.data)).toBe('m2');

    // 4) Edição nos dois lados: conflito, nada se perde.
    await fs.writeText('P', 'main.tex', 'local');
    drive.setContent(drive.find('main.tex')!.id, 'nuvem');
    ({ state, report } = await sync(state));
    expect(report.conflicts).toEqual(['main (conflito Drive).tex']);
    expect(await fs.readText('P', 'main.tex')).toBe('local');
    expect(await fs.readText('P', 'main (conflito Drive).tex')).toBe('nuvem');
    expect(text(drive.find('main.tex')!.data)).toBe('local');

    // A cópia do conflito é um arquivo comum: sobe na próxima sincronização.
    ({ state, report } = await sync(state));
    expect(report.uploaded).toEqual(['main (conflito Drive).tex']);

    // 5) Exclusões: local → vai para a lixeira do Drive; no Drive → apaga local.
    await fs.remove('P', 'cap/intro.tex');
    drive.items.get(drive.find('main (conflito Drive).tex')!.id)!.trashed = true;
    ({ state, report } = await sync(state));
    expect(report.deletedRemote).toEqual(['cap/intro.tex']);
    expect(report.deletedLocal).toEqual(['main (conflito Drive).tex']);
    expect(drive.find('intro.tex')).toBeUndefined();

    // 6) Edição vence exclusão.
    await fs.writeText('P', 'main.tex', 'editado');
    drive.items.get(drive.find('main.tex')!.id)!.trashed = true;
    ({ state, report } = await sync(state));
    expect(report.uploaded).toEqual(['main.tex']);
    expect(text(drive.find('main.tex')!.data)).toBe('editado');

    // 7) Pasta apagada no Drive: recria e sobe de novo, sem perder arquivos locais.
    drive.items.get(folder.id)!.trashed = true;
    ({ report } = await sync(state));
    expect(report.uploaded).toContain('main.tex');
    expect(await fs.readText('P', 'main.tex')).toBe('editado');
  });

  test('existing on both sides without history: equal is adopted, different becomes a conflict', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('Q', [
      { path: 'a.tex', content: 'igual' },
      { path: 'b.tex', content: 'local' },
    ]);
    const folder = await client().createFolder('Q');
    await client().upload('a.tex', folder.id, new TextEncoder().encode('igual'));
    await client().upload('b.tex', folder.id, new TextEncoder().encode('nuvem'));
    const { report } = await syncWithDrive({
      drive: client(),
      fs,
      root: 'Q',
      projectName: 'Q',
      state: { folderId: folder.id, files: {} },
    });
    expect(report.conflicts).toEqual(['b (conflito Drive).tex']);
    expect(report.uploaded).toEqual(['b.tex']);
    expect(await fs.readText('Q', 'b (conflito Drive).tex')).toBe('nuvem');
  });

  test('a failure on one file does not stop the rest nor lose progress', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('S', [
      { path: 'a.tex', content: 'a' },
      { path: 'b.tex', content: 'b' },
      { path: 'c.tex', content: 'c' },
    ]);
    let failB = true;
    const flaky: typeof fetch = async (input, init) => {
      const body = init?.body;
      if (
        failB &&
        body instanceof Uint8Array &&
        new TextDecoder().decode(body).includes('"name":"b.tex"')
      ) {
        return new Response('boom', { status: 500 });
      }
      return fetch(input, init);
    };
    const saved: DriveSyncState[] = [];
    const run = (drv: DriveClient, state: DriveSyncState | null) =>
      syncWithDrive({
        drive: drv,
        fs,
        root: 'S',
        projectName: 'S',
        state,
        onProgress: (st) => saved.push(st),
      });
    const first = await run(new DriveClient(flaky, async () => 'tok', drive.endpoints), null);
    expect(first.report.uploaded).toEqual(['a.tex', 'c.tex']);
    expect(first.report.errors).toHaveLength(1);
    expect(first.report.errors[0]).toMatch(/^b\.tex: /);
    // O id da pasta foi gravado antes de qualquer upload (sem pastas duplicadas na próxima vez).
    expect(saved[0]?.folderId).toBe(first.state.folderId);

    failB = false;
    const second = await run(client(), first.state);
    expect(second.report).toMatchObject({ uploaded: ['b.tex'], conflicts: [], errors: [] });
    expect([...drive.items.values()].filter((i) => i.name === 'S' && !i.trashed)).toHaveLength(1);
  });

  test('items the app cannot sync (no checksum) are left alone', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('T', [{ path: 'x.tex', content: 'x' }]);
    const folder = await client().createFolder('T');
    // Arquivo nativo do Google: sem md5Checksum.
    drive.items.set('doc1', {
      id: 'doc1',
      name: 'x.tex',
      mimeType: 'application/vnd.google-apps.document',
      parents: [folder.id],
      data: new Uint8Array(),
      trashed: false,
    });
    const { report } = await syncWithDrive({
      drive: client(),
      fs,
      root: 'T',
      projectName: 'T',
      state: { folderId: folder.id, files: {} },
    });
    expect(report.deletedLocal).toEqual([]);
    expect(await fs.readText('T', 'x.tex')).toBe('x');
  });

  test('an invalid token fails with a clear error', async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('R', [{ path: 'a.tex', content: 'x' }]);
    const bad = new DriveClient(fetch, async () => 'errado', drive.endpoints);
    await expect(
      syncWithDrive({ drive: bad, fs, root: 'R', projectName: 'R', state: null }),
    ).rejects.toThrow(/401/);
  });
});
