import { unzipSync, zipSync } from 'fflate';
import { omml } from './omml';
import { attr, findAll, first, isNode, kids, parseXml, textOf, type XNode } from './xml';

/** Conversão de .docx → projeto LaTeX, feita em TypeScript (igual no Windows, macOS e web). */
export interface DocxConversion {
  /** `main.tex` e `figuras/…`. */
  files: Record<string, Uint8Array>;
  /** Coisas que não foram convertidas e merecem revisão. */
  warnings: string[];
}

const MAX_XML_BYTES = 40 * 1024 * 1024;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_BYTES = 200 * 1024 * 1024;
const MAX_IMAGES = 400;
/** Largura útil de uma página A4 com margens de 2,5 cm, em EMU (para escalar as figuras). */
const TEXT_WIDTH_EMU = 5_760_720;
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'pdf']);
const LANGS: Array<[RegExp, string]> = [
  [/^pt-pt/i, 'portuguese'],
  [/^pt/i, 'brazilian'],
  [/^en/i, 'english'],
  [/^es/i, 'spanish'],
  [/^fr/i, 'french'],
  [/^de/i, 'ngerman'],
  [/^it/i, 'italian'],
];
const SECTIONS = ['section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph'];
const decoder = new TextDecoder();
const encoder = new TextEncoder();

interface Fmt {
  b?: boolean;
  i?: boolean;
  u?: boolean;
  s?: boolean;
  sup?: boolean;
  sub?: boolean;
}
type Token = { text: string; fmt: Fmt } | { raw: string };

interface Style {
  name: string;
  basedOn?: string;
  numPr?: { id: string; level: number };
}

interface Ctx {
  styles: Map<string, Style>;
  ordered: Map<string, boolean[]>;
  rels: Map<string, { target: string; external: boolean }>;
  footnotes: Map<string, XNode>;
  media: Record<string, Uint8Array>;
  images: Map<string, string>;
  files: Record<string, Uint8Array>;
  warnings: Set<string>;
  usesStrike: boolean;
  inCell: boolean;
  inFootnote: boolean;
}

export function escapeLatex(s: string): string {
  let out = '';
  for (const ch of s) {
    switch (ch) {
      case '\\':
        out += '\\textbackslash{}';
        break;
      case '&':
      case '%':
      case '$':
      case '#':
      case '_':
      case '{':
      case '}':
        out += `\\${ch}`;
        break;
      case '~':
        out += '\\textasciitilde{}';
        break;
      case '^':
        out += '\\textasciicircum{}';
        break;
      case '\u00a0':
        out += '~';
        break;
      case '\u00ad':
      case '\u200b':
      case '\ufeff':
        break;
      default:
        // Controles (exceto tab) não existem em texto LaTeX.
        out += ch < ' ' && ch !== '\t' ? '' : ch;
    }
  }
  return out;
}

const toggle = (n: XNode | undefined): boolean | undefined => {
  if (!n) return undefined;
  const v = attr(n, 'w:val');
  return !(v === '0' || v === 'false' || v === 'off');
};

function readFmt(rPr: XNode | undefined): Fmt {
  const u = attr(first(rPr, 'w:u'), 'w:val');
  const va = attr(first(rPr, 'w:vertAlign'), 'w:val');
  return {
    b: toggle(first(rPr, 'w:b')),
    i: toggle(first(rPr, 'w:i')),
    u: first(rPr, 'w:u') ? u !== 'none' : undefined,
    s: toggle(first(rPr, 'w:strike')),
    sup: va === 'superscript' || undefined,
    sub: va === 'subscript' || undefined,
  };
}

const sameFmt = (a: Fmt, b: Fmt) =>
  !!a.b === !!b.b &&
  !!a.i === !!b.i &&
  !!a.u === !!b.u &&
  !!a.s === !!b.s &&
  !!a.sup === !!b.sup &&
  !!a.sub === !!b.sub;

function wrap(text: string, fmt: Fmt, ctx: Ctx): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  if (!m[2]) return text;
  let core = m[2];
  if (fmt.sup) core = `\\textsuperscript{${core}}`;
  if (fmt.sub) core = `\\textsubscript{${core}}`;
  if (fmt.b) core = `\\textbf{${core}}`;
  if (fmt.i) core = `\\textit{${core}}`;
  if (fmt.u) core = `\\underline{${core}}`;
  if (fmt.s) {
    ctx.usesStrike = true;
    core = `\\sout{${core}}`;
  }
  return m[1] + core + m[3];
}

function render(tokens: Token[], ctx: Ctx): string {
  let out = '';
  let run: { text: string; fmt: Fmt } | null = null;
  const flush = () => {
    if (run) out += wrap(run.text, run.fmt, ctx);
    run = null;
  };
  for (const t of tokens) {
    if ('raw' in t) {
      flush();
      out += t.raw;
    } else if (run && sameFmt(run.fmt, t.fmt)) {
      run.text += t.text;
    } else {
      flush();
      run = { text: t.text, fmt: t.fmt };
    }
  }
  flush();
  return out;
}

const mathOf = (n: XNode): string => omml(n).replace(/\s+/g, ' ').trim();

function imageToken(drawing: XNode, ctx: Ctx): Token | null {
  const blip = findAll(drawing, 'a:blip')[0];
  const rid = attr(blip, 'r:embed');
  const target = rid ? ctx.rels.get(rid)?.target : undefined;
  if (!target) return null;
  const media = target.replace(/^\/?(word\/)?/, 'word/');
  const base = media.split('/').pop() ?? 'imagem';
  const ext = base.split('.').pop()?.toLowerCase() ?? '';
  if (!IMAGE_EXT.has(ext) || !ctx.media[media]) {
    ctx.warnings.add(
      `Imagem ${base} não convertida (formato não suportado pelo LaTeX: use PNG ou JPG).`,
    );
    return { raw: `% [imagem não convertida: ${base.replace(/[^\w.-]/g, '_')}]` };
  }
  let name = ctx.images.get(media);
  if (!name) {
    name = `figuras/${base.replace(/[^\w.-]+/g, '_')}`;
    ctx.images.set(media, name);
    ctx.files[name] = ctx.media[media]!;
  }
  const cx = Number(attr(findAll(drawing, 'wp:extent')[0], 'cx'));
  const frac = cx > 0 ? Math.min(1, Math.max(0.05, cx / TEXT_WIDTH_EMU)) : 0.8;
  return { raw: `\\includegraphics[width=${frac.toFixed(2)}\\linewidth]{${name}}` };
}

function hrefUrl(u: string): string {
  return u
    .replace(/\\/g, '/')
    .replace(/[{}]/g, '')
    .replace(/%/g, '\\%')
    .replace(/#/g, '\\#')
    .replace(/\s+/g, '%20');
}

function footnoteToken(id: string, ctx: Ctx): Token | null {
  const note = ctx.footnotes.get(id);
  if (!note || ctx.inFootnote) return null;
  ctx.inFootnote = true;
  const text = kids(note, 'w:p')
    .map((p) => inline(p.children, ctx).trim())
    .filter(Boolean)
    .join(' ');
  ctx.inFootnote = false;
  return { raw: `\\footnote{${text}}` };
}

function runTokens(r: XNode, inherited: Fmt, ctx: Ctx): Token[] {
  const own = readFmt(first(r, 'w:rPr'));
  const fmt: Fmt = {
    b: own.b ?? inherited.b,
    i: own.i ?? inherited.i,
    u: own.u ?? inherited.u,
    s: own.s ?? inherited.s,
    sup: own.sup ?? inherited.sup,
    sub: own.sub ?? inherited.sub,
  };
  const out: Token[] = [];
  for (const c of r.children) {
    if (!isNode(c)) continue;
    if (c.name === 'w:t') out.push({ text: escapeLatex(textOf(c)), fmt });
    else if (c.name === 'w:tab') out.push({ text: '\\quad{}', fmt: {} });
    else if (c.name === 'w:br' || c.name === 'w:cr') {
      if (attr(c, 'w:type') === 'page') out.push({ raw: '\n\\newpage\n' });
      else out.push({ raw: ctx.inCell || ctx.inFootnote ? ' ' : '\\\\\n' });
    } else if (c.name === 'w:drawing') {
      const t = imageToken(c, ctx);
      if (t) out.push(t);
    } else if (c.name === 'w:footnoteReference') {
      const t = footnoteToken(attr(c, 'w:id') ?? '', ctx);
      if (t) out.push(t);
    } else if (
      c.name === 'w:txbxContent' ||
      (c.name === 'mc:AlternateContent' && findAll(c, 'w:txbxContent').length)
    ) {
      ctx.warnings.add('Caixas de texto não foram convertidas.');
    }
  }
  return out;
}

function tokens(children: Array<XNode | string>, inherited: Fmt, ctx: Ctx): Token[] {
  const out: Token[] = [];
  for (const c of children) {
    if (!isNode(c)) continue;
    switch (c.name) {
      case 'w:r':
        out.push(...runTokens(c, inherited, ctx));
        break;
      case 'w:hyperlink': {
        const rid = attr(c, 'r:id');
        const rel = rid ? ctx.rels.get(rid) : undefined;
        const inner = render(tokens(c.children, inherited, ctx), ctx);
        out.push({
          raw: rel?.external && rel.target ? `\\href{${hrefUrl(rel.target)}}{${inner}}` : inner,
        });
        break;
      }
      case 'w:ins':
      case 'w:smartTag':
      case 'w:fldSimple':
      case 'w:sdt':
      case 'w:sdtContent':
      case 'w:customXml':
        out.push(...tokens(c.children, inherited, ctx));
        break;
      case 'mc:AlternateContent': {
        // Só o ramo principal: o "Fallback" repete o mesmo conteúdo.
        const choice = first(c, 'mc:Choice');
        if (choice) out.push(...tokens(choice.children, inherited, ctx));
        break;
      }
      case 'm:oMath':
        out.push({ raw: `$${mathOf(c)}$` });
        break;
      case 'm:oMathPara':
        out.push({
          raw: kids(c, 'm:oMath')
            .map((m) => `\n\\[${mathOf(m)}\\]\n`)
            .join(''),
        });
        break;
      default:
    }
  }
  return out;
}

function inline(children: Array<XNode | string>, ctx: Ctx, inherited: Fmt = {}): string {
  return render(tokens(children, inherited, ctx), ctx);
}

function styleChain(id: string | undefined, ctx: Ctx): Style[] {
  const chain: Style[] = [];
  for (
    let s = id ? ctx.styles.get(id) : undefined;
    s && chain.length < 6;
    s = s.basedOn ? ctx.styles.get(s.basedOn) : undefined
  ) {
    chain.push(s);
  }
  return chain;
}

function headingLevel(pPr: XNode | undefined, ctx: Ctx): number {
  const id = attr(first(pPr, 'w:pStyle'), 'w:val');
  for (const s of styleChain(id, ctx)) {
    const m = /^(?:heading|t[ií]tulo)\s*(\d)$/i.exec(s.name);
    if (m) return Number(m[1]);
  }
  const m = id ? /^(?:heading|ttulo|titulo)(\d)$/i.exec(id) : null;
  if (m) return Number(m[1]);
  const outline = attr(first(pPr, 'w:outlineLvl'), 'w:val');
  return outline !== undefined && Number(outline) < 5 ? Number(outline) + 1 : 0;
}

const isTitle = (pPr: XNode | undefined, ctx: Ctx) =>
  styleChain(attr(first(pPr, 'w:pStyle'), 'w:val'), ctx).some((s) =>
    /^(title|t[ií]tulo)$/i.test(s.name),
  );

function listInfo(pPr: XNode | undefined, ctx: Ctx): { ordered: boolean; level: number } | null {
  const numPr = first(pPr, 'w:numPr');
  let id = attr(first(numPr, 'w:numId'), 'w:val');
  let level = Number(attr(first(numPr, 'w:ilvl'), 'w:val') ?? 0);
  if (!numPr) {
    const fromStyle = styleChain(attr(first(pPr, 'w:pStyle'), 'w:val'), ctx).find(
      (s) => s.numPr,
    )?.numPr;
    if (!fromStyle) return null;
    id = fromStyle.id;
    level = fromStyle.level;
  }
  if (!id || id === '0') return null;
  const ordered = ctx.ordered.get(id)?.[level] ?? false;
  return { ordered, level: Math.min(Math.max(level, 0), 3) };
}

type Block =
  { kind: 'raw'; text: string } | { kind: 'item'; ordered: boolean; level: number; text: string };

function paragraph(p: XNode, ctx: Ctx, title: { text?: string }): Block | null {
  const pPr = first(p, 'w:pPr');
  const body = inline(p.children, ctx).trim();
  const onlyMath = !!first(p, 'm:oMath') && !findAll(p, 'w:t').some((t) => textOf(t).trim());
  if (!body) return null;

  if (isTitle(pPr, ctx) && title.text === undefined) {
    title.text = inline(p.children, ctx, { b: false }).trim();
    return null;
  }
  const level = headingLevel(pPr, ctx);
  if (level > 0) {
    const text = inline(p.children, ctx, { b: false })
      .replace(/\\\\\n/g, ' ')
      .trim();
    return { kind: 'raw', text: `\\${SECTIONS[Math.min(level, 5) - 1]}{${text}}` };
  }
  const list = listInfo(pPr, ctx);
  if (list) return { kind: 'item', ...list, text: body.replace(/\\\\\n$/, '') };
  const clean = body.replace(/^(\\\\\n)+|(\\\\\n)+$/g, '');
  if (onlyMath && /^\$[\s\S]*\$$/.test(clean)) {
    return { kind: 'raw', text: clean.replace(/^\$([\s\S]*)\$$/, '\\[$1\\]') };
  }
  const jc = attr(first(pPr, 'w:jc'), 'w:val');
  if (/^\\includegraphics[^\n]*$/.test(clean) || jc === 'center') {
    return { kind: 'raw', text: `\\begin{center}\n${clean}\n\\end{center}` };
  }
  if (jc === 'right')
    return { kind: 'raw', text: `\\begin{flushright}\n${clean}\n\\end{flushright}` };
  return { kind: 'raw', text: clean };
}

function table(tbl: XNode, ctx: Ctx): string {
  const rows = kids(tbl, 'w:tr').map((tr) =>
    kids(tr, 'w:tc').map((tc) => {
      ctx.inCell = true;
      const text = kids(tc, 'w:p')
        .map((p) => inline(p.children, ctx).trim())
        .filter(Boolean)
        .join(' ');
      ctx.inCell = false;
      const span = Number(attr(first(first(tc, 'w:tcPr'), 'w:gridSpan'), 'w:val') ?? 1) || 1;
      if (first(first(tc, 'w:tcPr'), 'w:vMerge'))
        ctx.warnings.add('Células mescladas na vertical foram simplificadas.');
      return { text, span };
    }),
  );
  const cols = Math.max(1, ...rows.map((r) => r.reduce((n, c) => n + c.span, 0)));
  const longest = Math.max(0, ...rows.flat().map((c) => c.text.length));
  const colSpec =
    longest > 25 && cols <= 8 ? `p{\\dimexpr 0.95\\linewidth/${cols}-2\\tabcolsep\\relax}` : 'l';
  const lines = rows.map((r) => {
    const cells = r.map((c) => (c.span > 1 ? `\\multicolumn{${c.span}}{|l|}{${c.text}}` : c.text));
    return `${cells.join(' & ')} \\\\ \\hline`;
  });
  return `\\begin{center}\n\\begin{tabular}{|${`${colSpec}|`.repeat(cols)}}\n\\hline\n${lines.join('\n')}\n\\end{tabular}\n\\end{center}`;
}

function assemble(blocks: Block[]): string {
  const out: string[] = [];
  const stack: boolean[] = [];
  const closeTo = (depth: number) => {
    while (stack.length > depth)
      out.push(`${'  '.repeat(stack.length - 1)}\\end{${stack.pop() ? 'enumerate' : 'itemize'}}`);
  };
  for (const b of blocks) {
    if (b.kind === 'raw') {
      closeTo(0);
      out.push('', b.text);
      continue;
    }
    closeTo(b.level + 1);
    if (stack.length === b.level + 1 && stack[b.level] !== b.ordered) closeTo(b.level);
    while (stack.length < b.level + 1) {
      const ordered = stack.length === b.level ? b.ordered : false;
      out.push(`${'  '.repeat(stack.length)}\\begin{${ordered ? 'enumerate' : 'itemize'}}`);
      stack.push(ordered);
    }
    out.push(`${'  '.repeat(b.level + 1)}\\item ${b.text}`);
  }
  closeTo(0);
  return out.join('\n').trim();
}

function loadStyles(xml: XNode | undefined): Map<string, Style> {
  const map = new Map<string, Style>();
  for (const s of kids(xml, 'w:style')) {
    const id = attr(s, 'w:styleId');
    if (!id) continue;
    const numPr = first(first(s, 'w:pPr'), 'w:numPr');
    const numId = attr(first(numPr, 'w:numId'), 'w:val');
    map.set(id, {
      name: attr(first(s, 'w:name'), 'w:val') ?? id,
      basedOn: attr(first(s, 'w:basedOn'), 'w:val'),
      numPr: numId
        ? { id: numId, level: Number(attr(first(numPr, 'w:ilvl'), 'w:val') ?? 0) }
        : undefined,
    });
  }
  return map;
}

function loadNumbering(xml: XNode | undefined): Map<string, boolean[]> {
  const abstracts = new Map<string, boolean[]>();
  for (const a of kids(xml, 'w:abstractNum')) {
    const levels: boolean[] = [];
    for (const l of kids(a, 'w:lvl')) {
      const fmt = attr(first(l, 'w:numFmt'), 'w:val') ?? 'decimal';
      levels[Number(attr(l, 'w:ilvl') ?? 0)] = fmt !== 'bullet' && fmt !== 'none';
    }
    abstracts.set(attr(a, 'w:abstractNumId') ?? '', levels);
  }
  const nums = new Map<string, boolean[]>();
  for (const n of kids(xml, 'w:num')) {
    const abs = abstracts.get(attr(first(n, 'w:abstractNumId'), 'w:val') ?? '');
    if (abs) nums.set(attr(n, 'w:numId') ?? '', abs);
  }
  return nums;
}

function detectLanguage(...docs: Array<XNode | undefined>): string | null {
  for (const d of docs) {
    for (const l of d ? findAll(d, 'w:lang') : []) {
      const v = attr(l, 'w:val');
      const hit = v ? LANGS.find(([re]) => re.test(v)) : undefined;
      if (hit) return hit[1];
    }
  }
  return null;
}

function readPackage(docx: Uint8Array): Record<string, Uint8Array> {
  let total = 0;
  let images = 0;
  const wanted = (name: string) =>
    /^word\/(document|styles|numbering|footnotes)\.xml$/.test(name) ||
    name === 'word/_rels/document.xml.rels' ||
    name.startsWith('word/media/');
  try {
    return unzipSync(docx, {
      filter: (f) => {
        if (!wanted(f.name)) return false;
        const isMedia = f.name.startsWith('word/media/');
        if (f.originalSize > (isMedia ? MAX_IMAGE_BYTES : MAX_XML_BYTES)) {
          throw new Error(`O arquivo ${f.name} é grande demais.`);
        }
        total += f.originalSize;
        if (total > MAX_TOTAL_BYTES || (isMedia && ++images > MAX_IMAGES)) {
          throw new Error('O documento é grande demais para importar.');
        }
        return true;
      },
    });
  } catch (err) {
    if (err instanceof Error && /grande demais/.test(err.message)) throw err;
    throw new Error(
      'Arquivo .docx inválido ou corrompido (arquivos .doc antigos não são aceitos: salve como .docx).',
    );
  }
}

export function docxToLatex(docx: Uint8Array): DocxConversion {
  const pkg = readPackage(docx);
  if (!pkg['word/document.xml'])
    throw new Error('Arquivo .docx inválido: não há word/document.xml.');
  const documentRoot = first(parseXml(decoder.decode(pkg['word/document.xml'])), 'w:document');
  const body = first(documentRoot, 'w:body');
  if (!body) throw new Error('Arquivo .docx inválido: documento sem corpo.');
  const stylesXml = pkg['word/styles.xml']
    ? first(parseXml(decoder.decode(pkg['word/styles.xml'])), 'w:styles')
    : undefined;
  const numberingXml = pkg['word/numbering.xml']
    ? first(parseXml(decoder.decode(pkg['word/numbering.xml'])), 'w:numbering')
    : undefined;
  const footXml = pkg['word/footnotes.xml']
    ? first(parseXml(decoder.decode(pkg['word/footnotes.xml'])), 'w:footnotes')
    : undefined;
  const relsXml = pkg['word/_rels/document.xml.rels']
    ? parseXml(decoder.decode(pkg['word/_rels/document.xml.rels']))
    : undefined;

  const ctx: Ctx = {
    styles: loadStyles(stylesXml),
    ordered: loadNumbering(numberingXml),
    rels: new Map(
      findAll(relsXml ?? { name: '', attrs: {}, children: [] }, 'Relationship').map((r) => [
        r.attrs.Id ?? '',
        { target: r.attrs.Target ?? '', external: r.attrs.TargetMode === 'External' },
      ]),
    ),
    footnotes: new Map(
      kids(footXml, 'w:footnote')
        .filter((f) => !['-1', '0'].includes(attr(f, 'w:id') ?? ''))
        .map((f) => [attr(f, 'w:id') ?? '', f]),
    ),
    media: pkg,
    images: new Map(),
    files: {},
    warnings: new Set(),
    usesStrike: false,
    inCell: false,
    inFootnote: false,
  };

  const title: { text?: string } = {};
  const blocks: Block[] = [];
  const walk = (children: Array<XNode | string>) => {
    for (const c of children) {
      if (!isNode(c)) continue;
      if (c.name === 'w:p') {
        const b = paragraph(c, ctx, title);
        if (b) blocks.push(b);
      } else if (c.name === 'w:tbl') {
        blocks.push({ kind: 'raw', text: table(c, ctx) });
      } else if (c.name === 'w:sdt' || c.name === 'w:sdtContent' || c.name === 'w:customXml') {
        walk(c.children);
      }
    }
  };
  walk(body.children);

  const lang = detectLanguage(documentRoot, stylesXml);
  const preamble = [
    '\\documentclass[12pt,a4paper]{article}',
    '\\usepackage{iftex}',
    '\\ifPDFTeX\\usepackage[T1]{fontenc}\\usepackage[utf8]{inputenc}\\fi',
    lang ? `\\usepackage[${lang}]{babel}` : '',
    '\\usepackage[a4paper,margin=2.5cm]{geometry}',
    '\\usepackage{amsmath,amssymb}',
    '\\usepackage{graphicx}',
    ctx.usesStrike ? '\\usepackage[normalem]{ulem}' : '',
    '\\usepackage{hyperref}',
    '',
    title.text ? `\\title{${title.text}}\n\\author{}\n\\date{}` : '',
  ];
  const tex = [
    ...preamble.filter((l, i) => l || i === 8),
    '',
    '\\begin{document}',
    title.text ? '\\maketitle' : '',
    '',
    assemble(blocks),
    '',
    '\\end{document}',
    '',
  ].join('\n');

  if (!blocks.length && !title.text)
    ctx.warnings.add('O documento não tem texto que possa ser convertido.');
  ctx.files['main.tex'] = encoder.encode(tex);
  return { files: ctx.files, warnings: [...ctx.warnings] };
}

/** O mesmo resultado como um .zip, que o importador de projetos já sabe abrir. */
export function docxToProjectZip(docx: Uint8Array): { zip: Uint8Array; warnings: string[] } {
  const { files, warnings } = docxToLatex(docx);
  return { zip: zipSync(files, { level: 6 }), warnings };
}
