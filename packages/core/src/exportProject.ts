import { zipSync } from 'fflate';
import type { ProjectFs } from './platform';
import type { FileNode } from './types';

const filePaths = (nodes: FileNode[]): string[] =>
  nodes.flatMap((n) => (n.kind === 'dir' ? filePaths(n.children ?? []) : [n.path]));

/** Caminho "absoluto" aceito por `readBinaryAbsolute` (desktop: pasta real; web: "projeto/..."). */
export const absolutePath = (root: string, relPath: string): string =>
  `${root.replace(/[\\/]+$/, '')}/${relPath}`;

/**
 * ZIP com os arquivos visíveis do projeto (sem `.capivatex` e `.git`), no formato que o
 * Overleaf importa. Pastas vazias não entram.
 */
export async function exportProjectZip(fs: ProjectFs, root: string): Promise<Uint8Array> {
  const paths = filePaths(await fs.listTree(root));
  const entries: Record<string, Uint8Array> = {};
  for (const path of paths) entries[path] = await fs.readBinaryAbsolute(absolutePath(root, path));
  return zipSync(entries, { level: 6 });
}

export const OVERLEAF_OPEN_URL = 'https://www.overleaf.com/docs';
/** Acima disto o formulário POST costuma ser recusado: melhor exportar e enviar o ZIP. */
export const OVERLEAF_MAX_BYTES = 8 * 1024 * 1024;

/** Campos do formulário "Abrir no Overleaf" (ZIP como data URI). */
export function overleafFields(zip: Uint8Array, engine?: string): Record<string, string> {
  if (zip.length > OVERLEAF_MAX_BYTES) {
    throw new Error(
      'Projeto grande demais para abrir direto no Overleaf: baixe o .zip e envie em Novo projeto → Enviar projeto.',
    );
  }
  let binary = '';
  for (let i = 0; i < zip.length; i += 0x8000)
    binary += String.fromCharCode(...zip.subarray(i, i + 0x8000));
  return {
    snip_uri: `data:application/zip;base64,${btoa(binary)}`,
    ...(engine ? { engine } : {}),
  };
}

/** Nome de arquivo seguro a partir do nome do projeto. */
export function exportFileName(projectName: string, ext: string): string {
  const base = projectName.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_').trim() || 'projeto';
  return `${base}.${ext}`;
}
