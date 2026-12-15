import type * as Y from 'yjs';

/** Faz `ytext` ficar igual a `next` com a menor troca possível (prefixo e sufixo comuns ficam). */
export function applyTextDiff(ytext: Y.Text, next: string, origin?: unknown): boolean {
  const current = ytext.toString();
  if (current === next) return false;
  let start = 0;
  const max = Math.min(current.length, next.length);
  while (start < max && current.charCodeAt(start) === next.charCodeAt(start)) start++;
  let endCur = current.length;
  let endNext = next.length;
  while (
    endCur > start &&
    endNext > start &&
    current.charCodeAt(endCur - 1) === next.charCodeAt(endNext - 1)
  ) {
    endCur--;
    endNext--;
  }
  const apply = () => {
    if (endCur > start) ytext.delete(start, endCur - start);
    if (endNext > start) ytext.insert(start, next.slice(start, endNext));
  };
  if (ytext.doc) ytext.doc.transact(apply, origin);
  else apply();
  return true;
}
