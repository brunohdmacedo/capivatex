import type { CompileProgress } from 'capivatex-core';

/** Classifica uma linha de saída do compilador (Tectonic, MiKTeX, TeX Live). */
export function classifyOutputLine(text: string): CompileProgress {
  const tectonic = /^note: downloading (.+)$/.exec(text.trim());
  if (tectonic) return { kind: 'download', item: tectonic[1] };
  const miktex = /(?:Installing package|installing package)\s+([\w.-]+)/.exec(text);
  if (miktex) return { kind: 'download', item: miktex[1] };
  const stage = /^Running '?(pdflatex|xelatex|lualatex|bibtex|biber|makeindex|tectonic)/i.exec(
    text.trim(),
  );
  if (stage) return { kind: 'stage', stage: stage[1].toLowerCase() };
  return { kind: 'line', text };
}
