import { hoverTooltip, type Tooltip } from '@codemirror/view';
import { mathRanges } from 'capivatex-core';

type KatexModule = typeof import('katex');
let katex: Promise<KatexModule['default']> | undefined;

/** KaTeX (e suas fontes) só é baixado na primeira fórmula que o usuário apontar. */
function loadKatex() {
  katex ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(
    ([m]) => m.default,
  );
  return katex;
}

/** Ao passar o mouse sobre uma fórmula, mostra como ela fica renderizada. */
export const mathHover = hoverTooltip(
  async (view, pos): Promise<Tooltip | null> => {
    // Só olha a vizinhança: fórmulas não passam de algumas linhas.
    const line = view.state.doc.lineAt(pos);
    const from = Math.max(0, line.from - 2000);
    const to = Math.min(view.state.doc.length, line.to + 2000);
    const base = from;
    const hit = mathRanges(view.state.sliceDoc(from, to)).find(
      (m) => pos >= base + m.from && pos <= base + m.to,
    );
    if (!hit) return null;
    const k = await loadKatex();
    return {
      pos: base + hit.from,
      end: base + hit.to,
      above: true,
      create() {
        const dom = document.createElement('div');
        dom.className = 'cm-math-preview';
        dom.style.padding = '6px 10px';
        dom.style.maxWidth = '40em';
        dom.style.overflow = 'auto';
        try {
          k.render(hit.tex, dom, {
            displayMode: hit.display,
            throwOnError: true,
            output: 'html',
            trust: false,
          });
        } catch (err) {
          dom.style.color = '#ef4444';
          dom.style.fontFamily = 'monospace';
          dom.textContent =
            err instanceof Error
              ? err.message.replace(/^KaTeX parse error: /, '')
              : 'Fórmula inválida';
        }
        return { dom };
      },
    };
  },
  { hideOnChange: true, hoverTime: 250 },
);
