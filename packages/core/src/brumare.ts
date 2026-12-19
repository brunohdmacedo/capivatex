// Integração com o BrUMaRe: `\brumare{fig-dos}` no texto vira a figura exportada pelo BrUMaRe com esse nome.
// O BrUMaRe grava `figuras/brumare/fig-dos.png`; o comando abaixo inclui o arquivo no lugar da citação.

/** Pasta do projeto onde ficam as figuras enviadas pelo BrUMaRe. */
export const BRUMARE_DIR = 'figuras/brumare';

/** Preâmbulo que define `\brumare[opções]{nome}` (largura 0,9 da linha por padrão). */
export const BRUMARE_PREAMBLE = [
  '\\usepackage{graphicx}',
  '\\newcommand{\\brumare}[2][width=0.9\\linewidth]{\\includegraphics[#1]{figuras/brumare/#2}}',
];

/** Nome de figura aceito: letras, números, `-`, `_` e `.` (sem barras). */
export const isBrumareId = (id: string): boolean => /^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,79}$/u.test(id);

/** Nomes citados com `\brumare{…}` (ignora comentários e a própria definição do comando). */
export function findBrumareCitations(text: string): string[] {
  const clean = text.replace(/(^|[^\\])%.*$/gm, '$1');
  const out = new Set<string>();
  for (const m of clean.matchAll(/\\brumare\s*(?:\[[^\]]*\])?\s*\{([^{}#]+)\}/g)) {
    const id = m[1]!.trim();
    if (isBrumareId(id)) out.add(id);
  }
  return [...out];
}

/** O documento já define o comando `\brumare`? */
export const definesBrumare = (text: string): boolean =>
  /\\(?:re)?newcommand\*?\s*\{?\\brumare\b/.test(text) || /\\def\\brumare\b/.test(text);

/** Nome do arquivo gravado para uma figura (`fig-dos` → `fig-dos.png`; extensões conhecidas ficam). */
export function brumareFileName(id: string, ext = 'png'): string {
  return /\.(png|jpe?g|pdf)$/i.test(id) ? id : `${id}.${ext}`;
}

/** Id citado que corresponde a um arquivo solto (`fig-dos.png` → `fig-dos`), ou null. */
export function brumareIdForFile(fileName: string, cited: readonly string[]): string | null {
  const base = fileName.replace(/\.(png|jpe?g|pdf)$/i, '');
  return cited.find((c) => c === base || c === fileName) ?? null;
}
