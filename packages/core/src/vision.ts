import { zipSync } from 'fflate';

/**
 * Leitura de manuscrito por IA na nuvem (OPCIONAL, desligada por padrão).
 *
 * Diferente do OCR local, as imagens das páginas SAEM do computador para a API da
 * Anthropic, com a chave do próprio usuário. Nada é enviado sem o usuário ligar a opção.
 */

export const VISION_ENDPOINT = 'https://api.anthropic.com/v1/messages';
export const DEFAULT_VISION_MODEL = 'claude-sonnet-5-5';
const API_VERSION = '2023-06-01';
const MAX_TOKENS = 8000;

export interface VisionImage {
  mediaType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64: string;
}

export interface VisionOptions {
  apiKey: string;
  model?: string;
  /** Idioma do texto manuscrito, para o prompt e o babel. */
  language: 'brazilian' | 'english';
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
}

const MODEL_RE = /^[a-z0-9][a-z0-9._-]{2,80}$/i;

function promptFor(language: VisionOptions['language']): string {
  const lang = language === 'brazilian' ? 'português do Brasil' : 'inglês';
  return [
    `A imagem é uma página de caderno manuscrito (${lang}).`,
    'Transcreva-a fielmente para LaTeX, apenas o CORPO (sem \\documentclass nem \\begin{document}).',
    'Use amsmath: equações em \\[ \\]/align*, \\frac, \\sqrt, \\ket{ } e \\bra{ } já definidos, \\boxed para resultados em caixa.',
    'Não resolva, não corrija e não invente nada. Se um trecho estiver ilegível ou duvidoso, transcreva o melhor palpite e adicione no fim da linha o comentário % REVISAR.',
    'Responda somente com o LaTeX, sem cercas de código e sem explicações.',
  ].join('\n');
}

/** Tira cercas ``` que o modelo às vezes coloca apesar do pedido. */
export function stripFences(text: string): string {
  const m = /^\s*```(?:latex|tex)?\s*\n([\s\S]*?)\n```\s*$/i.exec(text);
  return (m ? m[1]! : text).trim();
}

interface MessagesResponse {
  content?: { type: string; text?: string }[];
  error?: { message?: string };
}

/** Transcreve uma página. Erros de rede/API viram mensagens legíveis (sem vazar a chave). */
export async function transcribePage(image: VisionImage, opts: VisionOptions): Promise<string> {
  const apiKey = opts.apiKey.trim();
  if (!apiKey) throw new Error('Informe a chave da API para usar a leitura por IA.');
  const model = (opts.model ?? DEFAULT_VISION_MODEL).trim();
  if (!MODEL_RE.test(model)) throw new Error('Nome de modelo inválido.');
  const doFetch = opts.fetchFn ?? fetch;
  const res = await doFetch(VISION_ENDPOINT, {
    method: 'POST',
    signal: opts.signal,
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': API_VERSION,
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model,
      max_tokens: MAX_TOKENS,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: image.mediaType, data: image.base64 },
            },
            { type: 'text', text: promptFor(opts.language) },
          ],
        },
      ],
    }),
  });
  let data: MessagesResponse = {};
  try {
    data = (await res.json()) as MessagesResponse;
  } catch {
    // corpo não-JSON: tratado abaixo pelo status
  }
  if (!res.ok) {
    const why = data.error?.message ? `: ${data.error.message}` : '';
    throw new Error(`A API recusou a leitura (HTTP ${res.status})${why}`);
  }
  const text = (data.content ?? [])
    .filter((c) => c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join('\n');
  if (!text.trim()) throw new Error('A API não devolveu texto para esta página.');
  return stripFences(text);
}

const MACROS = [
  '\\newcommand{\\ket}[1]{\\lvert #1\\rangle}',
  '\\newcommand{\\bra}[1]{\\langle #1\\rvert}',
  '\\newcommand{\\braket}[2]{\\langle #1\\vert #2\\rangle}',
  '\\newcommand{\\ketbra}[2]{\\lvert #1\\rangle\\langle #2\\rvert}',
  '\\newcommand{\\Tr}{\\operatorname{Tr}}',
];

/** Monta o documento completo a partir dos corpos de cada página. */
export function visionToLatex(pages: string[], language: VisionOptions['language']): string {
  const body = pages.map((p, i) => `% --- página ${i + 1} ---\n${p}`).join('\n\n\\bigskip\n\n');
  return [
    '% Transcrito por IA na nuvem a partir de manuscrito. Revise: marcas % REVISAR indicam dúvida.',
    '\\documentclass[12pt,a4paper]{article}',
    '\\usepackage[T1]{fontenc}',
    '\\usepackage[utf8]{inputenc}',
    `\\usepackage[${language}]{babel}`,
    '\\usepackage{amsmath,amssymb}',
    '\\usepackage[margin=2.3cm]{geometry}',
    ...MACROS,
    '\\setlength{\\parindent}{0pt}',
    '\\begin{document}',
    '',
    body,
    '',
    '\\end{document}',
    '',
  ].join('\n');
}

/** Projeto pronto para o importador de ZIP: o LaTeX e o arquivo original ao lado. */
export function visionToProjectZip(
  pages: string[],
  original: { bytes: Uint8Array; ext: string },
  language: VisionOptions['language'],
): Uint8Array {
  const ext = original.ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
  return zipSync(
    {
      'main.tex': new TextEncoder().encode(visionToLatex(pages, language)),
      [`original.${ext}`]: original.bytes,
    },
    { level: 6 },
  );
}
