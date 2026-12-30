import type { EditorDropHandler, LatexEditorHandle } from 'capivatex-editor';
import {
  brumareIdForFile,
  BRUMARE_FIGURE_DIR,
  dropKind,
  dropTarget,
  figureEnvironment,
  FIGURE_MIME,
  galleryById,
  galleryInsertion,
  insertionPoint,
  latexImageName,
  missingPreamble,
  sniffImageFormat,
  snippetForFile,
  TREE_PATH_MIME,
} from 'capivatex-core';
import { useCallback, useRef, type RefObject } from 'react';
import { useApp } from './context';
import { readFiles } from './components/FileTree';

const GRAPHICX = ['\\usepackage{graphicx}'];

/** Insere `text` na linha do ponto solto e garante o preâmbulo que faltar. */
function put(handle: LatexEditorHandle, pos: number, text: string, preamble: string[]): void {
  const doc = handle.text();
  const at = insertionPoint(doc, pos);
  handle.insertAt(at, `\n${text}\n`);
  const now = handle.text();
  const missing = missingPreamble(now, preamble);
  const begin = now.indexOf('\\begin{document}');
  if (missing.length && begin >= 0) handle.insertAt(begin, `${missing.join('\n')}\n`);
}

/**
 * Arrastar para o editor:
 *  - figura da galeria → código TikZ (e pacotes) no ponto solto;
 *  - item da árvore → `\includegraphics` (imagem) ou `\input` (.tex);
 *  - arquivos do computador → vão para o projeto (imagens em `figuras/`) e entram no texto.
 */
export function useEditorDrop(editor: RefObject<LatexEditorHandle | null>): EditorDropHandler {
  const uploadFiles = useApp((s) => s.uploadFiles);
  const cited = useApp((s) => s.projectIndex.brumareCited);
  const citedRef = useRef(cited);
  citedRef.current = cited;
  return useCallback<EditorDropHandler>(
    (drop) => {
      const handle = editor.current;
      if (!handle) return false;

      if (drop.types.includes(FIGURE_MIME)) {
        const fig = galleryById(drop.getData(FIGURE_MIME));
        if (!fig) return false;
        const { text, preamble } = galleryInsertion(fig);
        put(handle, drop.pos, text, preamble);
        return true;
      }

      if (drop.types.includes(TREE_PATH_MIME)) {
        const snippet = snippetForFile(drop.getData(TREE_PATH_MIME));
        if (!snippet) return false;
        const isImage = dropKind(drop.getData(TREE_PATH_MIME)) === 'image';
        put(handle, drop.pos, snippet, isImage ? GRAPHICX : []);
        return true;
      }

      if (drop.files.length > 0) {
        const files = drop.files;
        void (async () => {
          const items = await readFiles(files);
          const snippets: string[] = [];
          let needsGraphicx = false;
          for (const item of items) {
            if (dropKind(item.name) === 'other') continue;
            // Figura do BrUMaRe: se o texto já cita \\brumare{nome}, vai para brumare/figure e a citação a usa.
            const brumareId =
              dropKind(item.name) === 'image'
                ? brumareIdForFile(item.name, citedRef.current)
                : null;
            if (brumareId) {
              await uploadFiles(BRUMARE_FIGURE_DIR, [{ name: item.name, data: item.data }]);
              continue;
            }
            const target = dropTarget(item.name);
            await uploadFiles(target.dir, [{ name: target.name, data: item.data }]);
            const path = target.dir ? `${target.dir}/${target.name}` : target.name;
            if (dropKind(item.name) === 'image') {
              // WebP, SVG, JPEG XL etc.: o texto usa a cópia .png que o envio criou.
              const format = item.data ? sniffImageFormat(item.data, item.name) : null;
              snippets.push(figureEnvironment(latexImageName(path, format)));
              needsGraphicx = true;
            } else if (dropKind(item.name) === 'tex' && item.data) {
              // Documento completo é só guardado; trecho vira \input.
              const src = new TextDecoder().decode(item.data);
              if (!/\\documentclass/.test(src)) {
                const s = snippetForFile(path);
                if (s) snippets.push(s);
              }
            }
          }
          if (snippets.length)
            put(handle, drop.pos, snippets.join('\n\n'), needsGraphicx ? GRAPHICX : []);
        })();
        return true;
      }
      return false;
    },
    [editor, uploadFiles],
  );
}
