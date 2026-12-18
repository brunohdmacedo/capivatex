import { useCallback, useState } from 'react';
import type { FigureOptions, Shape } from 'capivatex-core';

export interface FigureDoc {
  shapes: Shape[];
  options: FigureOptions;
}
interface History {
  past: FigureDoc[];
  present: FigureDoc;
  future: FigureDoc[];
}

const LIMIT = 100;
let counter = 0;
export const newId = (): string => `u${++counter}`;

export const EMPTY_FIGURE: FigureDoc = { shapes: [], options: { scale: 1 } };

/** Figura com desfazer/refazer. `live` muda sem registrar (durante um arrasto). */
export function useFigure(initial: FigureDoc = EMPTY_FIGURE) {
  const [h, setH] = useState<History>({ past: [], present: initial, future: [] });

  const commit = useCallback((fn: (d: FigureDoc) => FigureDoc) => {
    setH((s) => {
      const next = fn(s.present);
      return next === s.present
        ? s
        : { past: [...s.past, s.present].slice(-LIMIT), present: next, future: [] };
    });
  }, []);
  const live = useCallback((fn: (d: FigureDoc) => FigureDoc) => {
    setH((s) => ({ ...s, present: fn(s.present) }));
  }, []);
  const checkpoint = useCallback(() => {
    setH((s) => ({ ...s, past: [...s.past, s.present].slice(-LIMIT), future: [] }));
  }, []);
  const undo = useCallback(() => {
    setH((s) => {
      const prev = s.past[s.past.length - 1];
      return prev
        ? { past: s.past.slice(0, -1), present: prev, future: [s.present, ...s.future] }
        : s;
    });
  }, []);
  const redo = useCallback(() => {
    setH((s) => {
      const [next, ...rest] = s.future;
      return next ? { past: [...s.past, s.present], present: next, future: rest } : s;
    });
  }, []);

  return {
    doc: h.present,
    canUndo: h.past.length > 0,
    canRedo: h.future.length > 0,
    commit,
    live,
    checkpoint,
    undo,
    redo,
  };
}
