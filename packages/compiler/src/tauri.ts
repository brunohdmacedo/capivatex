import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  CompileProgress,
  CompileRequest,
  CompileResult,
  CompilerBackend,
  EngineInfo,
} from 'capivatex-core';
import { classifyOutputLine } from './progress';

/** Backend que delega a compilação ao processo Rust (Tectonic sidecar ou TeX do sistema). */
export class TauriCompilerBackend implements CompilerBackend {
  detectEngines(): Promise<EngineInfo[]> {
    return invoke<EngineInfo[]>('detect_engines');
  }

  async compile(
    req: CompileRequest,
    onProgress?: (p: CompileProgress) => void,
  ): Promise<CompileResult> {
    const unlisten = await listen<string>('compile://output', (e) =>
      onProgress?.(classifyOutputLine(e.payload)),
    );
    try {
      return await invoke<CompileResult>('compile', { req });
    } finally {
      unlisten();
    }
  }
}
