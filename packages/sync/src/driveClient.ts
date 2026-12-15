import type { FetchFn } from './gitHttp';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  /** Ausente em pastas e em arquivos nativos do Google (Docs, Sheets). */
  md5Checksum?: string;
}

export interface DriveEndpoints {
  api: string;
  upload: string;
}

export const GOOGLE_ENDPOINTS: DriveEndpoints = {
  api: 'https://www.googleapis.com/drive/v3',
  upload: 'https://www.googleapis.com/upload/drive/v3',
};

const FIELDS = 'id,name,mimeType,md5Checksum';

export class DriveError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const encoder = new TextEncoder();

function multipart(metadata: object, data: Uint8Array, boundary: string): Uint8Array {
  const head = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`,
  );
  const tail = encoder.encode(`\r\n--${boundary}--`);
  const out = new Uint8Array(head.length + data.length + tail.length);
  out.set(head, 0);
  out.set(data, head.length);
  out.set(tail, head.length + data.length);
  return out;
}

/** Aspas simples e barras invertidas precisam de escape dentro de `q`. */
const quote = (value: string): string => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** Cliente mínimo da API do Google Drive v3 (escopo `drive.file`). */
export class DriveClient {
  constructor(
    private readonly fetchFn: FetchFn,
    private readonly token: () => Promise<string>,
    private readonly endpoints: DriveEndpoints = GOOGLE_ENDPOINTS,
  ) {}

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    const res = await this.fetchFn(url, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string>),
        Authorization: `Bearer ${await this.token()}`,
      },
    });
    if (!res.ok) {
      throw new DriveError(
        res.status,
        `Google Drive (${res.status}): ${(await res.text()).slice(0, 200)}`,
      );
    }
    return res;
  }

  async list(parentId: string): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let pageToken = '';
    do {
      const params = new URLSearchParams({
        q: `${quote(parentId)} in parents and trashed=false`,
        fields: `nextPageToken,files(${FIELDS})`,
        pageSize: '1000',
        ...(pageToken ? { pageToken } : {}),
      });
      const body = (await (await this.call(`${this.endpoints.api}/files?${params}`)).json()) as {
        files: DriveFile[];
        nextPageToken?: string;
      };
      files.push(...body.files);
      pageToken = body.nextPageToken ?? '';
    } while (pageToken);
    return files;
  }

  async createFolder(name: string, parentId?: string): Promise<DriveFile> {
    const res = await this.call(`${this.endpoints.api}/files?fields=${FIELDS}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: FOLDER_MIME,
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });
    return (await res.json()) as DriveFile;
  }

  async exists(id: string): Promise<boolean> {
    try {
      const res = await this.call(`${this.endpoints.api}/files/${id}?fields=id,trashed`);
      return !((await res.json()) as { trashed?: boolean }).trashed;
    } catch (err) {
      if (err instanceof DriveError && err.status === 404) return false;
      throw err;
    }
  }

  async upload(name: string, parentId: string, data: Uint8Array): Promise<DriveFile> {
    const boundary = `capivatex-${Math.random().toString(36).slice(2)}`;
    const res = await this.call(
      `${this.endpoints.upload}/files?uploadType=multipart&fields=${FIELDS}`,
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: multipart({ name, parents: [parentId] }, data, boundary) as BodyInit,
      },
    );
    return (await res.json()) as DriveFile;
  }

  async update(id: string, data: Uint8Array): Promise<DriveFile> {
    const res = await this.call(
      `${this.endpoints.upload}/files/${id}?uploadType=media&fields=${FIELDS}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: data as BodyInit,
      },
    );
    return (await res.json()) as DriveFile;
  }

  async download(id: string): Promise<Uint8Array> {
    const res = await this.call(`${this.endpoints.api}/files/${id}?alt=media`);
    return new Uint8Array(await res.arrayBuffer());
  }

  /** Envia para a lixeira do Drive (recuperável), nunca apaga de vez. */
  async trash(id: string): Promise<void> {
    await this.call(`${this.endpoints.api}/files/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
  }
}
