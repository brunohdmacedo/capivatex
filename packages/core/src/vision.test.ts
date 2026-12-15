import { unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import {
  stripFences,
  transcribePage,
  visionToLatex,
  visionToProjectZip,
  VISION_ENDPOINT,
} from './vision';

const IMG = { mediaType: 'image/jpeg' as const, base64: 'QUJD' };

function reply(body: unknown, status = 200): typeof fetch {
  return vi.fn(
    async () => new Response(JSON.stringify(body), { status }),
  ) as unknown as typeof fetch;
}

describe('vision', () => {
  it('remove cercas de código', () => {
    expect(stripFences('```latex\n\\[x\\]\n```')).toBe('\\[x\\]');
    expect(stripFences('sem cerca')).toBe('sem cerca');
  });

  it('exige a chave e valida o modelo', async () => {
    await expect(transcribePage(IMG, { apiKey: ' ', language: 'brazilian' })).rejects.toThrow(
      /chave/i,
    );
    await expect(
      transcribePage(IMG, { apiKey: 'k', model: 'x y!', language: 'brazilian' }),
    ).rejects.toThrow(/modelo/i);
  });

  it('envia a imagem à API com a chave do usuário e devolve o texto', async () => {
    const f = reply({ content: [{ type: 'text', text: '```latex\n\\[1+1\\]\n```' }] });
    const out = await transcribePage(IMG, { apiKey: 'sk-test', language: 'brazilian', fetchFn: f });
    expect(out).toBe('\\[1+1\\]');
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(url).toBe(VISION_ENDPOINT);
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('sk-test');
    expect(JSON.parse(init.body as string).messages[0].content[0].source.data).toBe('QUJD');
  });

  it('traduz erro da API sem vazar a chave', async () => {
    const f = reply({ error: { message: 'invalid x-api-key' } }, 401);
    const err = await transcribePage(IMG, { apiKey: 'sk-segredo', language: 'english', fetchFn: f })
      .then(() => null)
      .catch((e: Error) => e);
    expect(err?.message).toMatch(/401/);
    expect(err?.message).not.toContain('sk-segredo');
  });

  it('monta o documento e o ZIP do projeto', () => {
    const tex = visionToLatex(['a', 'b'], 'brazilian');
    expect(tex).toContain('\\usepackage[brazilian]{babel}');
    expect(tex).toContain('% --- página 2 ---');
    const files = unzipSync(
      visionToProjectZip(['a'], { bytes: new Uint8Array([1]), ext: 'PDF' }, 'english'),
    );
    expect(Object.keys(files).sort()).toEqual(['main.tex', 'original.pdf']);
  });
});
