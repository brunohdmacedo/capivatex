import { unzipSync, type UnzipFileInfo } from 'fflate';
import { isSafeRelativePath } from './paths';

export interface ZipEntry {
  path: string;
  data: Uint8Array;
}

/** Limites contra "zip bombs" (iguais aos do backend Rust). */
export const MAX_ZIP_ENTRIES = 5000;
export const MAX_ZIP_TOTAL_BYTES = 1024 * 1024 * 1024;

/** `.git` e `.capivatex` de um ZIP alheio nunca entram: o config do Git poderia apontar o token para outro servidor. */
const isReserved = (name: string): boolean =>
  name.split('/').some((part) => ['.git', '.capivatex'].includes(part.toLowerCase()));

function skip(name: string): boolean {
  return (
    isReserved(name) ||
    name.endsWith('/') ||
    name.startsWith('__MACOSX/') ||
    name.endsWith('.DS_Store')
  );
}

/**
 * Extrai um ZIP de projeto com segurança: descarta caminhos inseguros, pastas,
 * metadados do macOS; aplica limites e remove uma pasta-raiz única.
 */
export function unzipProject(bytes: Uint8Array): ZipEntry[] {
  let count = 0;
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (info: UnzipFileInfo) => {
      if (skip(info.name) || !isSafeRelativePath(info.name)) return false;
      count += 1;
      total += info.originalSize;
      if (count > MAX_ZIP_ENTRIES) throw new Error('ZIP com arquivos demais.');
      if (total > MAX_ZIP_TOTAL_BYTES)
        throw new Error('ZIP descompactado grande demais (máx. 1 GB).');
      return true;
    },
  });
  // O tamanho declarado pode mentir: confere o real.
  const entries = Object.entries(files).map(([path, data]) => ({ path, data }));
  if (entries.reduce((n, e) => n + e.data.length, 0) > MAX_ZIP_TOTAL_BYTES) {
    throw new Error('ZIP descompactado grande demais (máx. 1 GB).');
  }
  if (entries.length === 0) throw new Error('O ZIP não contém arquivos.');
  const tops = new Set(entries.map((e) => e.path.split('/')[0]));
  const nested = entries.every((e) => e.path.includes('/'));
  if (tops.size === 1 && nested) {
    const prefix = `${[...tops][0]}/`;
    return entries.map((e) => ({ path: e.path.slice(prefix.length), data: e.data }));
  }
  return entries;
}
