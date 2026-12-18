/** Utilitários de caminhos relativos ao projeto (sempre com "/"). */

const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/** Valida um nome de arquivo/pasta (um único componente), portável entre sistemas. */
export function validateFileName(name: string): string | null {
  const n = name;
  if (!n.trim() || n === '.' || n === '..') return 'empty';
  if (n.length > 255) return 'tooLong';
  if (FORBIDDEN.test(n)) return 'invalidChars';
  if (/[. ]$/.test(n) || /^\s/.test(n) || WINDOWS_RESERVED.test(n)) return 'invalidName';
  return null;
}

/** Caminho relativo seguro: componentes normais, sem "..", absolutos ou "\". */
export function isSafeRelativePath(path: string): boolean {
  if (!path || path.startsWith('/') || path.includes('\\') || /^[A-Za-z]:/.test(path)) return false;
  return path.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

export function joinPath(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name;
}

export function parentDir(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** `child` é o próprio `ancestor` ou está dentro dele. */
export function isWithin(child: string, ancestor: string): boolean {
  return child === ancestor || child.startsWith(`${ancestor}/`);
}

/** Recalcula um caminho depois que `from` foi renomeado/movido para `to`. */
export function remapPath(path: string, from: string, to: string): string {
  return isWithin(path, from) ? to + path.slice(from.length) : path;
}
