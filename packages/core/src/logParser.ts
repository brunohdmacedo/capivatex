import type { LogEntry } from './types';

const FILE_LINE_ERROR = /^((?:[A-Za-z]:)?[^:\n]*?\.(?:tex|sty|cls|bib|ltx|def)):(\d+): (.*)$/;
const LATEX_WARNING =
  /^((?:La|Pdf|Xe|Lua)?TeX(?: Font)?|Package [\w-]+|Class [\w-]+) Warning: (.*)$/;
const INPUT_LINE = /on input line (\d+)\.?/;
const BAD_BOX = /^(Overfull|Underfull) \\[hv]box .*?(?:at lines? (\d+)(?:--\d+)?)?$/;
const L_LINE = /^l\.(\d+)\b/;
const TECTONIC_NOISE = /^(something bad happened inside|halted on potentially-recoverable error)/;

/** Junta linhas quebradas pelo TeX na coluna 79 para facilitar o parsing. */
function unwrap(log: string): string[] {
  const out: string[] = [];
  let carry = '';
  for (const raw of log.replace(/\r\n?/g, '\n').split('\n')) {
    // Não cola em linhas que claramente começam uma nova mensagem.
    if (carry && /^(?:! |l\.\d|error: |\S+:\d+: )/.test(raw)) {
      out.push(carry);
      carry = '';
    }
    const line = carry + raw;
    if (raw.length === 79) {
      carry = line;
      continue;
    }
    carry = '';
    out.push(line);
  }
  if (carry) out.push(carry);
  return out;
}

const FILE_EXT = 'tex|sty|cls|bib|aux|bbl|def|cfg|clo|fd|ltx|dict|ldf|lua|out|toc|ind';
/** "(" seguido de um caminho (pode ter espaços, ex.: C:\\Program Files\\...) terminando em extensão TeX. */
const FILE_OPEN = new RegExp(
  `\\((?:"([^"]+\\.(?:${FILE_EXT}))"|((?:[A-Za-z]:)?[^()\\n"]*?\\.(?:${FILE_EXT})))(?=[\\s()]|$)|\\(|\\)`,
  'g',
);

/** Acompanha o arquivo corrente pela pilha de parênteses "(./arquivo.tex ... )". */
function trackFiles(line: string, stack: string[]): void {
  FILE_OPEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = FILE_OPEN.exec(line))) {
    const file = m[1] ?? m[2];
    if (file) stack.push(file.trim());
    else if (m[0] === '(')
      stack.push(''); // parêntese de texto comum: empilha marcador
    else if (stack.length) stack.pop();
  }
}

/** O arquivo pertence ao projeto (caminho relativo)? Arquivos do sistema não são navegáveis. */
export function isProjectFile(file: string | undefined): boolean {
  if (!file) return true;
  return !/^(?:[A-Za-z]:|\/)/.test(file.replace(/\\/g, '/'));
}

function normalizeFile(file: string | undefined): string | undefined {
  if (!file) return undefined;
  return file.replace(/\\/g, '/').replace(/^\.\//, '');
}

/** Converte o log bruto do TeX/Tectonic em entradas estruturadas e clicáveis. */
export function parseLatexLog(log: string): LogEntry[] {
  const lines = unwrap(log);
  const entries: LogEntry[] = [];
  const fileStack: string[] = [];
  const seen = new Set<string>();

  const push = (entry: LogEntry) => {
    const key = `${entry.severity}|${entry.file}|${entry.line}|${entry.message.replace(/[.\s]+$/, '')}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push(entry);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const current = () => normalizeFile([...fileStack].reverse().find((f) => f !== ''));

    const fle = FILE_LINE_ERROR.exec(line);
    if (fle) {
      push({
        severity: 'error',
        file: normalizeFile(fle[1]),
        line: Number(fle[2]),
        message: fle[3].trim(),
        raw: lines.slice(i, i + 3).join('\n'),
      });
      continue;
    }

    if (line.startsWith('! ')) {
      let lineNo: number | undefined;
      for (let j = i + 1; j < Math.min(lines.length, i + 12); j++) {
        const l = L_LINE.exec(lines[j]);
        if (l) {
          lineNo = Number(l[1]);
          break;
        }
      }
      push({
        severity: 'error',
        file: current(),
        line: lineNo,
        message: line.slice(2).trim(),
        raw: lines.slice(i, i + 4).join('\n'),
      });
      continue;
    }

    // Tectonic: "error: main.tex:12: Undefined control sequence"
    const tecErr = /^error: (?:(.+?):(\d+): )?(.*)$/.exec(line);
    if (tecErr && tecErr[3] && !TECTONIC_NOISE.test(tecErr[3])) {
      push({
        severity: 'error',
        file: normalizeFile(tecErr[1]),
        line: tecErr[2] ? Number(tecErr[2]) : undefined,
        message: tecErr[3].trim(),
        raw: line,
      });
      continue;
    }

    const warn = LATEX_WARNING.exec(line);
    if (warn) {
      let message = warn[2];
      // Avisos de pacotes continuam em linhas iniciadas por "(pacote)".
      let j = i + 1;
      while (j < lines.length && /^\([\w-]+\)\s/.test(lines[j])) {
        message += ' ' + lines[j].replace(/^\([\w-]+\)\s+/, '');
        j++;
      }
      const inLine = INPUT_LINE.exec(message);
      push({
        severity: 'warning',
        file: current(),
        line: inLine ? Number(inLine[1]) : undefined,
        message: `${warn[1]}: ${message.trim()}`,
        raw: lines.slice(i, j).join('\n'),
      });
      i = j - 1;
      continue;
    }

    const box = BAD_BOX.exec(line);
    if (box) {
      push({
        severity: 'info',
        file: current(),
        line: box[2] ? Number(box[2]) : undefined,
        message: line.trim(),
        raw: line,
      });
      continue;
    }

    trackFiles(line, fileStack);
  }
  return entries;
}

export function summarizeLog(entries: LogEntry[]): Record<LogEntry['severity'], number> {
  const counts = { error: 0, warning: 0, info: 0 };
  for (const e of entries) counts[e.severity]++;
  return counts;
}

/** Arquivo faltante citado num erro ("File `tikz-cd.sty' not found"), ou null. */
export function missingFileOf(entry: Pick<LogEntry, 'message' | 'raw'>): string | null {
  const text = `${entry.message}\n${entry.raw}`;
  const m =
    /File [`']([^'`\s]+\.(?:sty|cls|def|cfg|fd|clo|ldf|bst|tex))' not found/.exec(text) ??
    /Unable to find file "([^"\s]+)"/.exec(text) ??
    /couldn't find file '?([^'\s]+\.(?:sty|cls))'?/i.exec(text);
  return m ? (m[1].split(/[\\/]/).pop() ?? null) : null;
}
