import type { GitHttpRequest, GitHttpResponse, HttpClient } from 'isomorphic-git';

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

async function collect(
  body: AsyncIterableIterator<Uint8Array> | undefined,
): Promise<Uint8Array | undefined> {
  if (!body) return undefined;
  const chunks: Uint8Array[] = [];
  for await (const chunk of body) chunks.push(chunk);
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

async function* single(data: Uint8Array): AsyncIterableIterator<Uint8Array> {
  yield data;
}

/**
 * Cliente HTTP do isomorphic-git sobre um `fetch` qualquer: o do navegador (web) ou o do
 * plugin HTTP do Tauri (desktop, sem restrição de CORS).
 */
export function httpClient(fetchFn: FetchFn): HttpClient {
  return {
    async request({
      url,
      method = 'GET',
      headers = {},
      body,
    }: GitHttpRequest): Promise<GitHttpResponse> {
      const payload = await collect(body as AsyncIterableIterator<Uint8Array> | undefined);
      const res = await fetchFn(url, {
        method,
        headers,
        body: payload as BodyInit | undefined,
      });
      const responseHeaders: Record<string, string> = {};
      res.headers.forEach((value, key) => {
        responseHeaders[key] = value;
      });
      return {
        url: res.url || url,
        method,
        statusCode: res.status,
        statusMessage: res.statusText,
        headers: responseHeaders,
        body: single(new Uint8Array(await res.arrayBuffer())),
      };
    },
  };
}
