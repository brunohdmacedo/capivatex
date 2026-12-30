import {
  isLatexNative,
  isWithin,
  joinPath,
  latexImageName,
  remapPath,
  sniffImageFormat,
  validateFileName,
  type Platform,
} from 'capivatex-core';
import { convertToPng } from './lib/imageDecode';
import type { AppState, OpenDoc } from './store';
import { isTextFile } from './lib/files';
import type { Serial } from './lib/serial';

type Set = (partial: Partial<AppState>) => void;
type Get = () => AppState;

export interface UploadItem {
  name: string;
  /** `null`: não foi possível ler (ex.: uma pasta arrastada do Explorer) ou grande demais. */
  data: Uint8Array | null;
}

/** Mesmo limite do backend (200 MB). */
export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

export interface FileActions {
  createFileIn(dir: string, name: string): Promise<boolean>;
  createDirIn(dir: string, name: string): Promise<boolean>;
  renamePath(from: string, to: string): Promise<boolean>;
  deletePath(path: string): Promise<boolean>;
  uploadFiles(dir: string, items: UploadItem[]): Promise<number>;
}

const NAME_ERRORS: Record<string, string> = {
  empty: 'Informe um nome.',
  tooLong: 'Nome longo demais.',
  invalidChars: 'O nome não pode conter < > : " / \\ | ? *',
  invalidName: 'Nome não permitido.',
};

/** Ações do gerenciador de arquivos; mantêm abas, arquivo principal e cursor coerentes. */
export function createFileActions(
  platform: Platform,
  set: Set,
  get: Get,
  fail: (e: unknown) => void,
  /** Fila compartilhada com o salvamento: renomear/excluir nunca cruzam uma gravação. */
  serial: Serial,
  /** Grava os documentos alterados (sem entrar na fila; chamar de dentro dela). */
  writeDirty: () => Promise<void>,
): FileActions {
  const checkName = (name: string): boolean => {
    const problem = validateFileName(name);
    if (problem) fail(new Error(NAME_ERRORS[problem]));
    return !problem;
  };

  const run = async (op: (root: string) => Promise<void>): Promise<boolean> => {
    const project = get().project;
    if (!project) return false;
    try {
      await op(project.root);
      await get().refreshTree();
      return true;
    } catch (err) {
      fail(err);
      return false;
    }
  };

  return {
    async createFileIn(dir, name) {
      if (!checkName(name)) return false;
      const path = joinPath(dir, name);
      const ok = await run((root) => platform.fs.createFile(root, path));
      if (ok && isTextFile(path)) await get().openFile(path);
      return ok;
    },

    async createDirIn(dir, name) {
      if (!checkName(name)) return false;
      return run((root) => platform.fs.createDir(root, joinPath(dir, name)));
    },

    async renamePath(from, to) {
      if (from === to) return true;
      if (!checkName(to.slice(to.lastIndexOf('/') + 1))) return false;
      if (isWithin(to, from)) {
        fail(new Error('Não é possível mover uma pasta para dentro dela mesma.'));
        return false;
      }
      return serial(async () => {
        // Salva antes: o conteúdo em disco acompanha o arquivo movido. Dentro da fila, nenhum
        // salvamento automático pode regravar o caminho antigo depois da renomeação.
        await writeDirty();
        const ok = await run((root) => platform.fs.rename(root, from, to));
        if (!ok) return false;
        const { docs, activePath, mainFile } = get();
        const remapped: Record<string, OpenDoc> = {};
        for (const [path, doc] of Object.entries(docs)) remapped[remapPath(path, from, to)] = doc;
        set({
          docs: remapped,
          activePath: activePath && remapPath(activePath, from, to),
          mainFile: mainFile && remapPath(mainFile, from, to),
          jump: null,
          // O SyncTeX aponta para os caminhos antigos até a próxima compilação.
          synctex: null,
          pdfHighlight: null,
        });
        return true;
      });
    },

    deletePath(path) {
      return serial(async () => {
        const ok = await run((root) => platform.fs.remove(root, path));
        if (!ok) return false;
        const { docs, activePath, mainFile } = get();
        const kept = Object.fromEntries(Object.entries(docs).filter(([p]) => !isWithin(p, path)));
        set({
          docs: kept,
          activePath: activePath && isWithin(activePath, path) ? null : activePath,
          mainFile: mainFile && isWithin(mainFile, path) ? null : mainFile,
          synctex: null,
          pdfHighlight: null,
        });
        return true;
      });
    },

    async uploadFiles(dir, items) {
      const project = get().project;
      if (!project) return 0;
      let written = 0;
      for (const item of items) {
        if (!item.data) {
          fail(
            new Error(
              `"${item.name}" não foi enviado: pastas não são aceitas e o limite é de 200 MB por arquivo.`,
            ),
          );
          continue;
        }
        if (!checkName(item.name)) continue;
        try {
          await platform.fs.writeBinary(project.root, joinPath(dir, item.name), item.data);
          written += 1;
          // Figura que o LaTeX não inclui (WebP, SVG, JPEG XL, GIF, TIFF…): guarda também uma cópia .png.
          const format = sniffImageFormat(item.data, item.name);
          if (format && !isLatexNative(format) && format !== 'heic') {
            const pngName = latexImageName(item.name, format);
            try {
              const png = await convertToPng(item.data, item.name);
              await platform.fs.writeBinary(project.root, joinPath(dir, pngName), png);
              written += 1;
              set({ lastNotice: `${item.name} → ${pngName} (cópia em PNG para o LaTeX)` });
            } catch (convErr) {
              set({
                lastNotice: `${item.name} enviado, mas a cópia PNG não foi criada: ${convErr instanceof Error ? convErr.message : String(convErr)}`,
              });
            }
          }
        } catch (err) {
          fail(err);
        }
      }
      if (written > 0) await get().refreshTree();
      return written;
    },
  };
}
