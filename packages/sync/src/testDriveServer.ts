import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { FOLDER_MIME } from './driveClient';

interface Item {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  data: Uint8Array;
  trashed: boolean;
}

/** Só para testes: imita o trecho da API do Drive v3 que o CapivaTeX usa. */
export async function startFakeDrive(token: string) {
  const items = new Map<string, Item>();
  let counter = 0;
  const md5 = (d: Uint8Array) => createHash('md5').update(d).digest('hex');
  const view = (i: Item) => ({
    id: i.id,
    name: i.name,
    mimeType: i.mimeType,
    trashed: i.trashed,
    ...(i.mimeType === FOLDER_MIME ? {} : { md5Checksum: md5(i.data) }),
  });
  const create = (name: string, mimeType: string, parents: string[], data = new Uint8Array()) => {
    const item: Item = { id: `id${++counter}`, name, mimeType, parents, data, trashed: false };
    items.set(item.id, item);
    return item;
  };
  const body = async (req: IncomingMessage): Promise<Buffer> => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    return Buffer.concat(chunks);
  };

  const server = createServer(async (req, res) => {
    const json = (status: number, value: unknown) =>
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
    if (req.headers.authorization !== `Bearer ${token}`) return json(401, { error: 'auth' });
    const url = new URL(req.url ?? '/', 'http://x');
    const idMatch = /\/files\/([^/?]+)/.exec(url.pathname);
    const item = idMatch ? items.get(idMatch[1]!) : undefined;
    const raw = await body(req);

    if (req.method === 'GET' && url.pathname === '/drive/v3/files') {
      const parent = /'((?:[^'\\]|\\.)*)' in parents/.exec(url.searchParams.get('q') ?? '')?.[1];
      const found = [...items.values()].filter(
        (i) => !i.trashed && i.parents.includes(parent ?? ''),
      );
      return json(200, { files: found.map(view) });
    }
    if (req.method === 'POST' && url.pathname === '/drive/v3/files') {
      const meta = JSON.parse(raw.toString()) as {
        name: string;
        mimeType: string;
        parents?: string[];
      };
      return json(200, view(create(meta.name, meta.mimeType, meta.parents ?? [])));
    }
    if (req.method === 'POST' && url.pathname === '/upload/drive/v3/files') {
      const text = raw.toString('latin1');
      const boundary = /boundary=(.+)$/.exec(String(req.headers['content-type']))?.[1];
      const [, metaPart, dataPart] = text.split(`--${boundary}`);
      const meta = JSON.parse(metaPart!.split('\r\n\r\n')[1]!.trim()) as {
        name: string;
        parents: string[];
      };
      const start = dataPart!.indexOf('\r\n\r\n') + 4;
      const bytes = Buffer.from(dataPart!.slice(start, dataPart!.lastIndexOf('\r\n')), 'latin1');
      return json(200, view(create(meta.name, 'application/octet-stream', meta.parents, bytes)));
    }
    if (!item) return json(404, { error: 'not found' });
    if (req.method === 'GET' && url.searchParams.get('alt') === 'media') {
      return void res.writeHead(200).end(Buffer.from(item.data));
    }
    if (req.method === 'GET') return json(200, view(item));
    if (req.method === 'PATCH' && url.pathname.startsWith('/upload/')) {
      item.data = new Uint8Array(raw);
      return json(200, view(item));
    }
    if (req.method === 'PATCH') {
      if ((JSON.parse(raw.toString()) as { trashed?: boolean }).trashed) item.trashed = true;
      return json(200, view(item));
    }
    return json(405, {});
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}`;
  return {
    endpoints: { api: `${base}/drive/v3`, upload: `${base}/upload/drive/v3` },
    items,
    /** Edita por fora, como se fosse outra pessoa no Drive. */
    setContent(id: string, text: string) {
      items.get(id)!.data = new TextEncoder().encode(text);
    },
    find(name: string) {
      return [...items.values()].find((i) => i.name === name && !i.trashed);
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
