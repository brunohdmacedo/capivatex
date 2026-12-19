/** Identificadores de motores de compilação suportados. */
export type EngineId = 'tectonic' | 'pdflatex' | 'xelatex' | 'lualatex';

export type EngineSource = 'bundled' | 'system' | 'wasm' | 'remote';

export interface EngineInfo {
  id: EngineId;
  label: string;
  source: EngineSource;
  available: boolean;
  version?: string;
  path?: string;
  /** Distribuição TeX detectada (MiKTeX, TeX Live...). */
  distribution?: string;
}

export interface CompileRequest {
  projectRoot: string;
  /** Caminho relativo à raiz do projeto, ex.: "main.tex". */
  mainFile: string;
  engine: EngineId;
  /** MiKTeX: instala pacotes faltantes durante a compilação (padrão: sim). */
  autoInstall?: boolean;
}

export interface CompileResult {
  success: boolean;
  /** Caminho absoluto do PDF gerado (pode existir mesmo com erros). */
  pdfPath?: string;
  synctexPath?: string;
  log: string;
  durationMs: number;
  exitCode?: number;
}

export type CompileProgress =
  | { kind: 'line'; text: string }
  | { kind: 'download'; item: string }
  | { kind: 'stage'; stage: string };

export type LogSeverity = 'error' | 'warning' | 'info';

export interface LogEntry {
  severity: LogSeverity;
  message: string;
  file?: string;
  line?: number;
  /** Trecho bruto do log para contexto. */
  raw: string;
}

export interface FileNode {
  name: string;
  /** Caminho relativo à raiz, com '/' como separador. */
  path: string;
  kind: 'file' | 'dir';
  children?: FileNode[];
}

/** Projeto na lixeira: fica guardado por `TRASH_DAYS` dias e depois é apagado de vez. */
export interface TrashedProject {
  /** Identificador para restaurar ou apagar de vez. */
  id: string;
  name: string;
  /** Quando foi para a lixeira (ms desde 1970). */
  deletedMs: number;
}

/** Dias que um projeto apagado fica na lixeira. */
export const TRASH_DAYS = 30;
export const TRASH_MS = TRASH_DAYS * 24 * 60 * 60 * 1000;

/** Dias que faltam para o projeto ser apagado de vez (0 quando já venceu). */
export function trashDaysLeft(deletedMs: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((deletedMs + TRASH_MS - now) / 86_400_000));
}

export interface ProjectSummary {
  name: string;
  root: string;
  modifiedMs?: number;
}
