export type OutlineLevel =
  'part' | 'chapter' | 'section' | 'subsection' | 'subsubsection' | 'paragraph';

export interface OutlineItem {
  level: OutlineLevel;
  /** 0 (part) … 5 (paragraph). */
  depth: number;
  title: string;
  /** Linha (1-based) do comando. */
  line: number;
}

const LEVELS: OutlineLevel[] = [
  'part',
  'chapter',
  'section',
  'subsection',
  'subsubsection',
  'paragraph',
];

/** Texto legível de um título: tira comandos de formatação e chaves. */
function cleanTitle(raw: string): string {
  return raw
    .replace(/\\(?:textbf|textit|emph|texttt|textsc|underline)\{([^{}]*)\}/g, '$1')
    .replace(/\\[A-Za-z]+\*?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Estrutura do documento: \part … \paragraph, com a linha de cada um (comentários ignorados). */
export function extractOutline(text: string): OutlineItem[] {
  const items: OutlineItem[] = [];
  const re = new RegExp(
    String.raw`^[ \t]*\\(${LEVELS.join('|')})\*?(?:\[[^\]\n]*\])?\{((?:[^{}\n]|\{[^{}\n]*\})*)\}`,
    'gm',
  );
  for (const m of text.matchAll(re)) {
    const level = m[1] as OutlineLevel;
    items.push({
      level,
      depth: LEVELS.indexOf(level),
      title: cleanTitle(m[2] ?? '') || '(sem título)',
      line: text.slice(0, m.index).split('\n').length,
    });
  }
  return items;
}
