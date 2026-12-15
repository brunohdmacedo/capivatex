import { zipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { docxToLatex, escapeLatex } from './docx';
import { parseXml } from './xml';

const W =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array | undefined) => new TextDecoder().decode(b);

const run = (t: string, rPr = '') =>
  `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const para = (inner: string, pPr = '') =>
  `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`;

function docx(body: string, extra: Record<string, string | Uint8Array> = {}): Uint8Array {
  const files: Record<string, Uint8Array> = {
    'word/document.xml': enc(
      `<?xml version="1.0"?><w:document ${W}><w:body>${body}</w:body></w:document>`,
    ),
  };
  for (const [k, v] of Object.entries(extra)) files[k] = typeof v === 'string' ? enc(v) : v;
  return zipSync(files);
}

const STYLES = `<w:styles ${W}>
  <w:style w:styleId="Ttulo1"><w:name w:val="heading 1"/></w:style>
  <w:style w:styleId="Ttulo2"><w:name w:val="heading 2"/></w:style>
  <w:style w:styleId="Title"><w:name w:val="Title"/></w:style>
  <w:docDefaults><w:rPrDefault><w:rPr><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault></w:docDefaults>
</w:styles>`;
const NUMBERING = `<w:numbering ${W}>
  <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>
  <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;
const item = (t: string, id: string, lvl = 0) =>
  para(run(t), `<w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${id}"/></w:numPr>`);

describe('escape', () => {
  test('escapes LaTeX specials and drops invisible characters', () => {
    expect(escapeLatex('50% & R$ 3_x #1 {a} ~ ^ \\')).toBe(
      '50\\% \\& R\\$ 3\\_x \\#1 \\{a\\} \\textasciitilde{} \\textasciicircum{} \\textbackslash{}',
    );
    expect(escapeLatex('a\u00a0b\u00adc\u0001')).toBe('a~bc');
  });
});

describe('xml', () => {
  test('parses attributes, entities, CDATA and self-closing tags', () => {
    const root = parseXml(
      '<?xml version="1.0"?><a x="1 &amp; 2"><b/><c><![CDATA[<z>]]></c>t&lt;&#65;</a>',
    );
    const a = root.children[0] as { attrs: Record<string, string>; children: unknown[] };
    expect(a.attrs.x).toBe('1 & 2');
    expect(a.children).toHaveLength(3);
    expect(a.children[2]).toBe('t<A');
  });
});

describe('docxToLatex', () => {
  test('headings, formatting, paragraphs, language and escaping', () => {
    const { files } = docxToLatex(
      docx(
        para(run('Meu Artigo'), '<w:pStyle w:val="Title"/>') +
          para(run('Introdução'), '<w:pStyle w:val="Ttulo1"/>') +
          para(
            run('Texto com ') +
              run('negrito', '<w:b/>') +
              run(' e ') +
              run('itálico', '<w:i/>') +
              run(' 50% de R$ 3.'),
          ) +
          para(run('Sub'), '<w:pStyle w:val="Ttulo2"/>') +
          para(run('x') + run('2', '<w:vertAlign w:val="superscript"/>')),
        { 'word/styles.xml': STYLES },
      ),
    );
    const tex = dec(files['main.tex']);
    expect(tex).toContain('\\usepackage[brazilian]{babel}');
    expect(tex).toContain('\\title{Meu Artigo}');
    expect(tex).toContain('\\maketitle');
    expect(tex).toContain('\\section{Introdução}');
    expect(tex).toContain('\\subsection{Sub}');
    expect(tex).toContain('Texto com \\textbf{negrito} e \\textit{itálico} 50\\% de R\\$ 3.');
    expect(tex).toContain('x\\textsuperscript{2}');
  });

  test('merges adjacent runs with the same format and keeps spaces outside commands', () => {
    const tex = dec(
      docxToLatex(docx(para(run('um ', '<w:b/>') + run('dois ', '<w:b/>') + run('três')))).files[
        'main.tex'
      ],
    );
    expect(tex).toContain('\\textbf{um dois} três');
  });

  test('bullet and numbered lists, with nesting', () => {
    const tex = dec(
      docxToLatex(
        docx(
          item('a', '1') +
            item('b', '1', 1) +
            item('c', '1') +
            para(run('fim')) +
            item('um', '2') +
            item('dois', '2'),
          {
            'word/numbering.xml': NUMBERING,
          },
        ),
      ).files['main.tex'],
    );
    expect(tex).toMatch(
      /\\begin\{itemize\}\n {2}\\item a\n {2}\\begin\{itemize\}\n {4}\\item b\n {2}\\end\{itemize\}\n {2}\\item c\n\\end\{itemize\}/,
    );
    expect(tex).toMatch(/\\begin\{enumerate\}\n {2}\\item um\n {2}\\item dois\n\\end\{enumerate\}/);
  });

  test('tables with spans', () => {
    const cell = (t: string, span = 1) =>
      `<w:tc><w:tcPr>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}</w:tcPr>${para(run(t))}</w:tc>`;
    const tex = dec(
      docxToLatex(
        docx(
          `<w:tbl><w:tr>${cell('A')}${cell('B')}</w:tr><w:tr>${cell('junto', 2)}</w:tr></w:tbl>`,
        ),
      ).files['main.tex'],
    );
    expect(tex).toContain('\\begin{tabular}{|l|l|}');
    expect(tex).toContain('A & B \\\\ \\hline');
    expect(tex).toContain('\\multicolumn{2}{|l|}{junto} \\\\ \\hline');
  });

  test('hyperlinks, footnotes and page breaks', () => {
    const rels = `<Relationships><Relationship Id="rId1" Target="https://exemplo.org/a?b=1&amp;c=50%" TargetMode="External"/></Relationships>`;
    const notes = `<w:footnotes ${W}><w:footnote w:id="0"><w:p>${run('sep')}</w:p></w:footnote><w:footnote w:id="2"><w:p>${run('Nota 50%.')}</w:p></w:footnote></w:footnotes>`;
    const tex = dec(
      docxToLatex(
        docx(
          para(
            '<w:hyperlink r:id="rId1">' +
              run('site') +
              '</w:hyperlink>' +
              run(' texto') +
              '<w:r><w:footnoteReference w:id="2"/></w:r><w:r><w:br w:type="page"/></w:r>' +
              run('depois'),
          ),
          { 'word/_rels/document.xml.rels': rels, 'word/footnotes.xml': notes },
        ),
      ).files['main.tex'],
    );
    expect(tex).toContain('\\href{https://exemplo.org/a?b=1&c=50\\%}{site}');
    expect(tex).toContain('\\footnote{Nota 50\\%.}');
    expect(tex).toContain('\\newpage');
  });

  test('images are copied to figuras/ and scaled; unsupported formats warn', () => {
    const drawing = (rid: string, cx: number) =>
      `<w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="100"/><a:graphic><a:graphicData><a:pic><a:blipFill><a:blip r:embed="${rid}"/></a:blipFill></a:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    const rels = `<Relationships><Relationship Id="rId1" Target="media/foto 1.png"/><Relationship Id="rId2" Target="media/logo.emf"/></Relationships>`;
    const png = new Uint8Array([137, 80, 78, 71]);
    const { files, warnings } = docxToLatex(
      docx(para(drawing('rId1', 2_880_360)) + para(drawing('rId2', 1000)), {
        'word/_rels/document.xml.rels': rels,
        'word/media/foto 1.png': png,
        'word/media/logo.emf': new Uint8Array([1, 2]),
      }),
    );
    expect(files['figuras/foto_1.png']).toEqual(png);
    const tex = dec(files['main.tex']);
    expect(tex).toContain('\\includegraphics[width=0.50\\linewidth]{figuras/foto_1.png}');
    expect(tex).toContain('% [imagem não convertida: logo.emf]');
    expect(warnings.some((w) => /logo\.emf/.test(w))).toBe(true);
  });

  test('equations: fractions, powers, roots, sums, delimiters and functions', () => {
    const r = (t: string) => `<m:r><m:t>${t}</m:t></m:r>`;
    const e = (x: string) => `<m:e>${x}</m:e>`;
    const inlineEq = `<m:oMath><m:f><m:num>${r('a')}</m:num><m:den>${r('b')}</m:den></m:f>${r('=')}<m:sSup>${e(r('x'))}<m:sup>${r('2')}</m:sup></m:sSup></m:oMath>`;
    const display = `<m:oMath><m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub>${r('i=1')}</m:sub><m:sup>${r('n')}</m:sup>${e(r('α'))}</m:nary>${r('+')}<m:rad><m:radPr/><m:deg/>${e(r('x'))}</m:rad>${r('+')}<m:d>${e(r('y'))}</m:d>${r('+')}<m:func><m:fName>${r('sin')}</m:fName>${e(r('θ'))}</m:func></m:oMath>`;
    const tex = dec(
      docxToLatex(
        docx(
          para(run('Vale ') + inlineEq + run(' sempre.')) +
            `<w:p><m:oMathPara>${display}</m:oMathPara></w:p>`,
        ),
      ).files['main.tex'],
    );
    expect(tex).toContain('Vale $\\frac{a}{b}={x}^{2}$ sempre.');
    expect(tex).toContain(
      '\\[\\sum_{i=1}^{n} \\alpha+\\sqrt{x}+\\left( y \\right)+\\sin \\theta\\]',
    );
  });

  test('a paragraph with only an inline equation becomes a display equation', () => {
    const tex = dec(
      docxToLatex(
        docx(
          `<w:p><m:oMath><m:r><m:t>E=mc</m:t></m:r><m:sSup><m:e><m:r><m:t> </m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:oMath></w:p>`,
        ),
      ).files['main.tex'],
    );
    expect(tex).toMatch(/\\\[E=mc/);
  });

  test('tracked deletions are skipped; insertions are kept', () => {
    const tex = dec(
      docxToLatex(
        docx(
          para(
            '<w:del><w:r><w:delText>velho</w:delText></w:r></w:del><w:ins>' +
              run('novo') +
              '</w:ins>',
          ),
        ),
      ).files['main.tex'],
    );
    expect(tex).toContain('novo');
    expect(tex).not.toContain('velho');
  });

  test('rejects things that are not a .docx, and oversized parts', () => {
    expect(() => docxToLatex(enc('isto não é um zip'))).toThrow(/inválido/);
    expect(() => docxToLatex(zipSync({ 'a.txt': enc('x') }))).toThrow(/word\/document\.xml/);
    const big = new Uint8Array(41 * 1024 * 1024);
    expect(() => docxToLatex(zipSync({ 'word/document.xml': big }))).toThrow(/grande demais/);
  });

  test('an empty document warns instead of failing', () => {
    expect(docxToLatex(docx('')).warnings.join(' ')).toMatch(/não tem texto/);
  });
});
