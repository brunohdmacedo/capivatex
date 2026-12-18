import { zipSync } from 'fflate';
import { escapeLatex } from './docx/docx';

/** Texto reconhecido por OCR (foto de caderno, página escaneada) → rascunho de projeto LaTeX. */
export interface OcrConversion {
  tex: string;
  warnings: string[];
}

const BULLET = /^\s*(?:[-•*·–—▪●○◦])\s+(.*)$/;
const NUMBERED = /^\s*(?:\d{1,2}[.)])\s+(.*)$/;
const HEADING_NUM = /^(\d{1,2})(\.\d{1,2})?[.)]?\s+(\S.{0,58})$/;
const MATH_SAFE = /^[A-Za-z0-9\s=+\-*/^_().,<>|]+$/;
const GREEK: Record<string, string> = {
  α: '\\alpha',
  β: '\\beta',
  γ: '\\gamma',
  δ: '\\delta',
  Δ: '\\Delta',
  θ: '\\theta',
  λ: '\\lambda',
  μ: '\\mu',
  π: '\\pi',
  σ: '\\sigma',
  Σ: '\\Sigma',
  φ: '\\varphi',
  ω: '\\omega',
  Ω: '\\Omega',
  ε: '\\epsilon',
  '×': '\\times',
  '÷': '\\div',
  '±': '\\pm',
  '≤': '\\leq',
  '≥': '\\geq',
  '≠': '\\neq',
  '≈': '\\approx',
  '→': '\\to',
  '·': '\\cdot',
  '∞': '\\infty',
};
const LIGATURES: Record<string, string> = { ﬁ: 'fi', ﬂ: 'fl', ﬀ: 'ff', ﬃ: 'ffi', ﬄ: 'ffl' };

/** Limpa artefatos comuns do OCR sem mudar o sentido. */
function cleanLine(line: string): string {
  return line
    .replace(/[ﬁﬂﬀﬃﬄ]/g, (c) => LIGATURES[c] ?? c)
    .replace(/^[|¦]\s*|\s*[|¦]$/g, '') // margens do caderno viram "|"
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/** "F = m a", "x^2 + 1 = 0": só caracteres seguros, com "=" e poucas palavras longas. */
function asEquation(line: string): string | null {
  if (!line.includes('=') || line.length > 90) return null;
  const mapped = [...line].map((c) => (GREEK[c] ? `${GREEK[c]} ` : c)).join('');
  if (!MATH_SAFE.test(mapped.replace(/\\[a-z]+/gi, ' '))) return null;
  const longWords = (line.match(/[A-Za-zÀ-ÿ]{4,}/g) ?? []).length;
  if (longWords > 1) return null;
  return mapped.replace(/\*/g, '\\cdot ').replace(/\s+/g, ' ').trim();
}

function heading(block: string[]): string | null {
  if (block.length !== 1) return null;
  const line = block[0]!;
  if (line.length > 60 || /[.:;,]$/.test(line)) return null;
  const num = HEADING_NUM.exec(line);
  if (num && !/[=+]/.test(line)) {
    const cmd = num[2] ? 'subsection' : 'section';
    return `\\${cmd}{${escapeLatex(num[3]!)}}`;
  }
  const letters = line.replace(/[^A-Za-zÀ-ÿ]/g, '');
  if (letters.length >= 4 && letters === letters.toUpperCase()) {
    const title = line.charAt(0) + line.slice(1).toLowerCase();
    return `\\section{${escapeLatex(title)}}`;
  }
  return null;
}

/** Junta as linhas de um parágrafo, desfazendo hifenização de fim de linha. */
function joinLines(lines: string[]): string {
  let out = '';
  for (const line of lines) {
    if (!out) out = line;
    else if (/[a-zà-ÿ]-$/.test(out) && /^[a-zà-ÿ]/.test(line)) out = out.slice(0, -1) + line;
    else out += ` ${line}`;
  }
  return out;
}

function listItems(block: string[]): { ordered: boolean; items: string[] } | null {
  const bullets = block.map((l) => BULLET.exec(l));
  if (bullets.every(Boolean)) return { ordered: false, items: bullets.map((m) => m![1]!) };
  const nums = block.map((l) => NUMBERED.exec(l));
  if (block.length > 1 && nums.every(Boolean))
    return { ordered: true, items: nums.map((m) => m![1]!) };
  return null;
}

export function ocrTextToLatex(raw: string, lang: string | null = null): OcrConversion {
  const warnings: string[] = [];
  const blocks = raw
    .replace(/\r\n?/g, '\n')
    .replace(/\f/g, '\n\n')
    .split(/\n\s*\n/)
    .map((b) => b.split('\n').map(cleanLine).filter(Boolean))
    .filter((b) => b.length);

  let equations = 0;
  const body: string[] = [];
  for (const block of blocks) {
    const head = heading(block);
    if (head) {
      body.push(head);
      continue;
    }
    const list = listItems(block);
    if (list) {
      const env = list.ordered ? 'enumerate' : 'itemize';
      body.push(
        `\\begin{${env}}\n${list.items.map((i) => `  \\item ${escapeLatex(i)}`).join('\n')}\n\\end{${env}}`,
      );
      continue;
    }
    // Linha por linha: equações simples ficam em modo matemático, o resto vira parágrafo.
    let para: string[] = [];
    const flush = () => {
      if (para.length) body.push(escapeLatex(joinLines(para)));
      para = [];
    };
    for (const line of block) {
      const eq = asEquation(line);
      if (eq) {
        flush();
        equations++;
        body.push(`% REVISAR: equação reconhecida por OCR\n\\[ ${eq} \\]`);
      } else {
        para.push(line);
      }
    }
    flush();
  }

  if (!body.length)
    warnings.push(
      'Nenhum texto foi reconhecido na imagem. Tente uma foto mais nítida e bem iluminada.',
    );
  if (equations) {
    warnings.push(
      `${equations} possível(is) equação(ões) foram marcadas com "REVISAR": o OCR erra expoentes, frações e símbolos.`,
    );
  }
  const tex = [
    '% Rascunho gerado por OCR a partir de uma foto: revise o texto e as equações.',
    '\\documentclass[12pt,a4paper]{article}',
    '\\usepackage{iftex}',
    '\\ifPDFTeX\\usepackage[T1]{fontenc}\\usepackage[utf8]{inputenc}\\fi',
    lang ? `\\usepackage[${lang}]{babel}` : '',
    '\\usepackage[a4paper,margin=2.5cm]{geometry}',
    '\\usepackage{amsmath,amssymb}',
    '',
    '\\begin{document}',
    '',
    body.join('\n\n'),
    '',
    '\\end{document}',
    '',
  ]
    .filter((l, i) => l !== '' || i >= 7)
    .join('\n');
  return { tex, warnings };
}

/** Projeto pronto para o importador de ZIP: o rascunho e a foto original ao lado. */
export function ocrToProjectZip(
  text: string,
  image: { bytes: Uint8Array; ext: string },
  lang: string | null,
): { zip: Uint8Array; warnings: string[] } {
  const { tex, warnings } = ocrTextToLatex(text, lang);
  const ext = image.ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
  const files: Record<string, Uint8Array> = {
    'main.tex': new TextEncoder().encode(tex),
    [`foto-original.${ext}`]: image.bytes,
  };
  return { zip: zipSync(files, { level: 6 }), warnings };
}
