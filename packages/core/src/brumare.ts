// Integração com o BrUMaRe: `\brumare{fig-dos}` no texto vira a figura exportada pelo BrUMaRe com esse nome.
// O BrUMaRe grava `brumare/figure/fig-dos.png` e `brumare/tex/fig-dos.tex`; o comando abaixo inclui a figura no lugar da citação.

/** Pasta do projeto que guarda o que o BrUMaRe envia: `figure/` (imagens) e `tex/` (o ambiente figure de cada uma). */
export const BRUMARE_DIR = 'brumare';
/** Imagens (PNG, JPG, PDF) enviadas pelo BrUMaRe. */
export const BRUMARE_FIGURE_DIR = 'brumare/figure';
/** Arquivos .tex (ambiente figure com largura, legenda, rótulo e fonte) enviados pelo BrUMaRe. */
export const BRUMARE_TEX_DIR = 'brumare/tex';
/** Pasta usada até a versão 1.15: os projetos antigos são migrados para as pastas acima. */
export const BRUMARE_LEGACY_DIR = 'figuras/brumare';

/** Pasta de destino de um arquivo enviado: `.tex` em brumare/tex, o resto (PNG, JPG, PDF) em brumare/figure. */
export const brumareFolderFor = (fileName: string): string =>
  /\.tex$/i.test(fileName) ? BRUMARE_TEX_DIR : BRUMARE_FIGURE_DIR;

/**
 * Define `\brumare[opções]{nome}`. Se o BrUMaRe enviou `brumare/tex/nome.tex` (o ambiente figure com largura,
 * legenda, rótulo e fonte escolhidos no BrUMaRe, que lê a imagem de `brumare/figure/`), ele é usado; senão entra só a imagem.
 */
export const BRUMARE_DEFINITION =
  '\\newcommand{\\brumare}[2][width=0.9\\linewidth]{\\IfFileExists{brumare/tex/#2.tex}{\\input{brumare/tex/#2.tex}}{\\includegraphics[#1]{brumare/figure/#2}}}';

/** Preâmbulo que define `\brumare[opções]{nome}` (largura 0,9 da linha por padrão). */
export const BRUMARE_PREAMBLE = ['\\usepackage{graphicx}', BRUMARE_DEFINITION];

/** Linha da definição antiga (só a imagem, ou com as pastas figuras/brumare), ou null se não há ou já está atual. */
export function outdatedBrumareDefinition(text: string): string | null {
  const m = /^[^\n%]*\\newcommand\*?\s*\{?\\brumare\b.*$/m.exec(text);
  return m && !m[0].includes('brumare/tex/') ? m[0] : null;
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

export interface BrumareMove {
  from: string;
  to: string;
  /** `.tex`: trocar `figuras/brumare/` por `brumare/figure/` dentro do arquivo. */
  rewriteTex: boolean;
}

/** O que mover de `figuras/brumare/` para `brumare/figure/` e `brumare/tex/` (não sobrescreve o que já existe lá). */
export function planBrumareMigration(paths: readonly string[]): BrumareMove[] {
  const have = new Set(paths);
  const prefix = `${BRUMARE_LEGACY_DIR}/`;
  const moves: BrumareMove[] = [];
  for (const p of paths) {
    if (!p.startsWith(prefix)) continue;
    const name = p.slice(prefix.length);
    if (!name || name.includes('/') || !isBrumareId(name.replace(/\.[^.]+$/, ''))) continue;
    const to = `${brumareFolderFor(name)}/${name}`;
    if (have.has(to)) continue;
    moves.push({ from: p, to, rewriteTex: /\.tex$/i.test(name) });
  }
  return moves;
}

/** Texto do `.tex` de uma figura antiga com o caminho da imagem nas pastas novas. */
export const migrateBrumareTex = (source: string): string =>
  source.split(`${BRUMARE_LEGACY_DIR}/`).join(`${BRUMARE_FIGURE_DIR}/`);
