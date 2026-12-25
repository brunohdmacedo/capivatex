// Integração com o BrUMaRe: `\brumare{fig-dos}` no texto vira a figura exportada pelo BrUMaRe com esse nome.
// O BrUMaRe grava `figuras/brumare/fig-dos.png`; o comando abaixo inclui o arquivo no lugar da citação.

/** Pasta do projeto onde ficam as figuras enviadas pelo BrUMaRe. */
export const BRUMARE_DIR = 'figuras/brumare';

/**
 * Define `\brumare[opções]{nome}`. Se o BrUMaRe enviou `figuras/brumare/nome.tex` (o ambiente figure com
 * largura, legenda, rótulo e fonte escolhidos no BrUMaRe), ele é usado; senão entra só a imagem.
 */
export const BRUMARE_DEFINITION =
  '\\newcommand{\\brumare}[2][width=0.9\\linewidth]{\\IfFileExists{figuras/brumare/#2.tex}{\\input{figuras/brumare/#2.tex}}{\\includegraphics[#1]{figuras/brumare/#2}}}';

/** Preâmbulo que define `\brumare[opções]{nome}` (largura 0,9 da linha por padrão). */
export const BRUMARE_PREAMBLE = ['\\usepackage{graphicx}', BRUMARE_DEFINITION];

/** Linha da definição antiga (sem o arquivo .tex do BrUMaRe), ou null se não há ou já está atual. */
export function outdatedBrumareDefinition(text: string): string | null {
  const m = /^[^\n%]*\\newcommand\*?\s*\{?\\brumare\b.*$/m.exec(text);
  return m && !m[0].includes('IfFileExists') ? m[0] : null;
}

/** Figura enviada pelo BrUMaRe: o `.tex` precisa ser só um ambiente figure, de tamanho pequeno. */
export function isBrumareFigureTex(source: string): boolean {
  const t = source.trim();
  return t.length <= 20000 && /^\\begin\{figure\}/.test(t) && /\\end\{figure\}$/.test(t);
}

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

/**
 * Deixa o projeto pronto para `\brumare{nome}` seguir o `.tex` enviado pelo BrUMaRe: troca a definição
 * antiga (só a imagem) pela atual e, se há citações sem definição em nenhum arquivo, acrescenta a
 * definição (e o graphicx) no preâmbulo do arquivo principal. Devolve só os arquivos que mudaram.
 */
export function ensureBrumareDefinition(
  files: readonly { path: string; content: string }[],
  mainFile: string,
): { path: string; content: string }[] {
  const out = new Map<string, string>();
  for (const f of files) {
    if (!/\.(tex|sty|cls)$/i.test(f.path)) continue;
    const old = outdatedBrumareDefinition(f.content);
    if (old)
      out.set(
        f.path,
        f.content.replace(old, () => BRUMARE_DEFINITION),
      );
  }
  const cited = files.some((f) => /\.tex$/i.test(f.path) && findBrumareCitations(f.content).length);
  const defined = files.some((f) => /\.(tex|sty|cls)$/i.test(f.path) && definesBrumare(f.content));
  const main = files.find((f) => f.path === mainFile);
  if (cited && !defined && main && !out.has(main.path)) {
    const begin = main.content.indexOf('\\begin{document}');
    if (begin >= 0) {
      const hasGraphicx = /\\usepackage(\[[^\]]*\])?\{[^}]*\bgraphicx\b/.test(main.content);
      const add = `${hasGraphicx ? '' : '\\usepackage{graphicx}\n'}${BRUMARE_DEFINITION}\n`;
      out.set(main.path, `${main.content.slice(0, begin)}${add}${main.content.slice(begin)}`);
    }
  }
  return [...out].map(([path, content]) => ({ path, content }));
}
