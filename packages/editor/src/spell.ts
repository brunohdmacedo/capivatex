import { Compartment, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { nonProseRanges } from 'capivatex-core';

export const spellCompartment = new Compartment();

const ignored = Decoration.mark({ attributes: { spellcheck: 'false' } });

const build = (text: string): DecorationSet =>
  Decoration.set(nonProseRanges(text).map(([from, to]) => ignored.range(from, to)));

/** Comandos, fórmulas e comentários ficam fora da correção: só a prosa é verificada. */
const nonProseField = StateField.define<DecorationSet>({
  create: (state) => build(state.doc.toString()),
  update: (value, tr) => (tr.docChanged ? build(tr.newDoc.toString()) : value),
  provide: (field) => EditorView.decorations.from(field),
});

/**
 * Corretor ortográfico do navegador/WebView (sem dicionários embutidos), restrito à prosa do LaTeX.
 * `lang` é um código BCP-47 ("pt-BR", "en-US"); null desliga.
 */
export function spellExtension(lang: string | null): Extension {
  if (!lang) return EditorView.contentAttributes.of({ spellcheck: 'false' });
  return [
    EditorView.contentAttributes.of({
      spellcheck: 'true',
      lang,
      autocorrect: 'off',
      autocapitalize: 'off',
    }),
    nonProseField,
  ];
}
