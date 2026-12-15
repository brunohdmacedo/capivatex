import { ocrToProjectZip, transcribePage, visionToProjectZip, type Platform } from 'capivatex-core';
import { createOcr, pdfPageImages, preparePhoto, preparePhotoColor } from './lib/photoOcr';
import { getVisionKey } from './lib/visionKey';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export interface PhotoState {
  busy: boolean;
  status: string;
  progress: number;
}

export const INITIAL_PHOTO: PhotoState = { busy: false, status: '', progress: 0 };

export interface PhotoActions {
  /** Foto de caderno/página → rascunho LaTeX (OCR local) num projeto novo. */
  importPhoto(name: string, bytes: Uint8Array, mime: string): Promise<void>;
}

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
/** Marca de fim de página: o conversor a trata como quebra de parágrafo. */
const PAGE_BREAK = '\f';

export function createPhotoActions(
  _platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
): PhotoActions {
  const patch = (p: Partial<PhotoState>) => set({ photo: { ...get().photo, ...p } });
  return {
    async importPhoto(name, bytes, mime) {
      if (get().photo.busy) return;
      const ext = EXT[mime];
      if (!ext) {
        fail(new Error('Formato não suportado. Use PNG, JPG, WebP ou PDF.'));
        return;
      }
      const portuguese = get().settings.locale.startsWith('pt');
      const babel = portuguese ? 'brazilian' : 'english';
      if (get().settings.cloudVision) {
        const apiKey = getVisionKey();
        if (!apiKey) {
          fail(new Error('Informe a chave da API para usar a leitura por IA.'));
          return;
        }
        patch({ busy: true, status: 'IA na nuvem', progress: 0 });
        try {
          const jpegs: string[] = [];
          if (ext === 'pdf') {
            for await (const page of pdfPageImages(bytes, true)) jpegs.push(page.jpeg ?? '');
          } else {
            jpegs.push(await preparePhotoColor(bytes, mime));
          }
          const pages: string[] = [];
          for (const [i, base64] of jpegs.entries()) {
            patch({ status: `página ${i + 1}/${jpegs.length}`, progress: i / jpegs.length });
            pages.push(
              await transcribePage(
                { mediaType: 'image/jpeg', base64 },
                { apiKey, language: babel },
              ),
            );
          }
          await get().importZip(name, visionToProjectZip(pages, { bytes, ext }, babel));
          fail(new Error('Leitura por IA concluída: revise o LaTeX (marcas % REVISAR).'));
        } catch (err) {
          fail(err);
        } finally {
          patch({ busy: false, status: '', progress: 0 });
        }
        return;
      }
      patch({ busy: true, status: 'preparando', progress: 0 });
      try {
        const ocr = await createOcr(portuguese ? 'por+eng' : 'eng', (p) =>
          patch({ status: p.status, progress: p.progress }),
        );
        let text: string;
        try {
          if (ext === 'pdf') {
            const pages: string[] = [];
            for await (const page of pdfPageImages(bytes)) {
              patch({
                status: `página ${page.index}/${page.total}`,
                progress: page.index / page.total,
              });
              pages.push(await ocr.recognize(page.blob));
            }
            text = pages.join(PAGE_BREAK);
          } else {
            text = await ocr.recognize(await preparePhoto(bytes, mime));
          }
        } finally {
          await ocr.terminate();
        }
        const { zip, warnings } = ocrToProjectZip(text, { bytes, ext }, babel);
        await get().importZip(name, zip);
        if (warnings.length) fail(new Error(`Foto → LaTeX, revise: ${warnings.join(' ')}`));
      } catch (err) {
        fail(err);
      } finally {
        patch({ busy: false, status: '', progress: 0 });
      }
    },
  };
}
