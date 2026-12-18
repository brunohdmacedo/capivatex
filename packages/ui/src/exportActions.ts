import {
  exportFileName,
  exportProjectZip,
  OVERLEAF_OPEN_URL,
  overleafFields,
  type Platform,
} from 'capivatex-core';
import type { AppState } from './store';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export interface ExportActions {
  /** Baixa/salva o projeto como .zip (o formato que o Overleaf importa). */
  exportZip(): Promise<void>;
  /** Baixa/salva o último PDF compilado. */
  exportPdf(): Promise<void>;
  /** Cria um projeto no Overleaf com os arquivos deste (web: direto; desktop: ZIP + site). */
  openInOverleaf(): Promise<void>;
}

export function createExportActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
  saveAll: () => Promise<void>,
): ExportActions {
  const save = async (name: string, data: Uint8Array, mime: string) => {
    if (!platform.saveFile) throw new Error('Exportar não está disponível nesta plataforma.');
    if (await platform.saveFile(name, data, mime)) set({ lastNotice: `${name} ✓` });
  };

  return {
    async exportZip() {
      const project = get().project;
      if (!project) return;
      try {
        // O ZIP sai do disco: grava antes o que ainda está só no editor.
        await saveAll();
        const zip = await exportProjectZip(platform.fs, project.root);
        await save(exportFileName(project.name, 'zip'), zip, 'application/zip');
      } catch (err) {
        fail(err);
      }
    },

    async openInOverleaf() {
      const project = get().project;
      if (!project) return;
      try {
        await saveAll();
        const zip = await exportProjectZip(platform.fs, project.root);
        if (platform.postForm) {
          platform.postForm(OVERLEAF_OPEN_URL, overleafFields(zip));
          return;
        }
        // Desktop: o navegador do sistema não aceita POST vindo do app; salva o ZIP e abre o site.
        await save(exportFileName(project.name, 'zip'), zip, 'application/zip');
        await platform.openExternal?.('https://www.overleaf.com/project');
      } catch (err) {
        fail(err);
      }
    },

    async exportPdf() {
      const { project, pdfData } = get();
      if (!project || !pdfData) return;
      try {
        await save(exportFileName(project.name, 'pdf'), pdfData, 'application/pdf');
      } catch (err) {
        fail(err);
      }
    },
  };
}
