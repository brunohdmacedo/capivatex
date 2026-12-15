import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';

/** Trecho destacado no editor (comentário, sugestão, erro ortográfico…). */
export interface EditorMark {
  from: number;
  to: number;
  className: string;
  title?: string;
}

interface SetMarks {
  group: string;
  marks: readonly EditorMark[];
}

const setMarksEffect = StateEffect.define<SetMarks>();

/** Cria o efeito que troca as marcas de um grupo (cada grupo é independente dos outros). */
export const setMarks = (group: string, marks: readonly EditorMark[]) =>
  setMarksEffect.of({ group, marks });

type Groups = ReadonlyMap<string, readonly EditorMark[]>;

const marksField = StateField.define<Groups>({
  create: () => new Map(),
  update(groups, tr) {
    let next = groups;
    if (tr.docChanged) {
      // As marcas acompanham a digitação.
      next = new Map(
        [...groups].map(([group, marks]) => [
          group,
          marks
            .map((m) => ({
              ...m,
              from: tr.changes.mapPos(m.from, 1),
              to: tr.changes.mapPos(m.to, -1),
            }))
            .filter((m) => m.to > m.from),
        ]),
      );
    }
    for (const effect of tr.effects) {
      if (!effect.is(setMarksEffect)) continue;
      const length = tr.newDoc.length;
      const clamped = effect.value.marks
        .map((m) => ({ ...m, from: Math.max(0, m.from), to: Math.min(length, m.to) }))
        .filter((m) => m.to > m.from);
      next = new Map(next).set(effect.value.group, clamped);
    }
    return next;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (groups) =>
      Decoration.set(
        [...groups.values()].flat().map((m) =>
          Decoration.mark({
            class: m.className,
            attributes: m.title ? { title: m.title } : undefined,
          }).range(m.from, m.to),
        ),
        true,
      ),
    ),
});

const marksTheme = EditorView.baseTheme({
  '.cm-review-comment': {
    backgroundColor: 'rgba(250, 204, 21, 0.28)',
    borderBottom: '2px solid #eab308',
  },
  '.cm-review-suggestion': {
    backgroundColor: 'rgba(59, 130, 246, 0.22)',
    borderBottom: '2px solid #3b82f6',
  },
  '.cm-spell-error': {
    textDecoration: 'underline wavy #ef4444',
    textUnderlineOffset: '3px',
  },
});

export const marksExtension = (): Extension => [marksField, marksTheme];
