import { EditorState, StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { EMPTY_INDEX, type ProjectIndex } from 'capivatex-core';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { EditorDropHandler } from './drop';
import { goToLine, insertSnippet, wrapWithCommand, wrapWithEnvironment } from './commands';
import { setMarks, type EditorMark } from './marks';
import { spellCompartment, spellExtension } from './spell';
import { EditorStateCache } from './stateCache';
import {
  createExtensions,
  type CollabBinding,
  fontCompartment,
  fontExtension,
  themeCompartment,
  themeExtension,
} from './extensions';

export interface LatexEditorHandle {
  goToLine(line: number): void;
  /** Linha (1-based) onde está o cursor. */
  cursorLine(): number;
  focus(): void;
  /** Seleção atual (texto vazio quando não há). */
  selection(): { from: number; to: number; text: string };
  /** Troca os destaques de um grupo (`review`, `spell`…). */
  setMarks(group: string, marks: readonly EditorMark[]): void;
  /** Seleciona e rola até o trecho. */
  goToRange(from: number, to: number): void;
  /** Envolve a seleção em \\cmd{…} (negrito, itálico…). */
  wrap(command: string): void;
  /** Envolve a seleção em \\begin{env}…\\end{env}. */
  wrapEnv(env: string): void;
  /** Insere texto na seleção; o cursor fica `cursorBack` caracteres antes do fim. */
  insert(text: string, cursorBack?: number): void;
  /** Texto inteiro do arquivo aberto. */
  text(): string;
  /** Insere texto numa posição, sem mexer na seleção. */
  insertAt(pos: number, text: string): void;
}

export interface LatexEditorProps {
  /** Identifica o arquivo aberto. Ao voltar a um arquivo, desfazer, cursor e dobras são restaurados. */
  docKey: string;
  initialValue: string;
  dark: boolean;
  fontSize: number;
  /** Idioma da correção ortográfica ("pt-BR", "en-US"); omitido ou null desliga. */
  spellLang?: string | null;
  /** Texto compartilhado deste arquivo; mude `docKey` ao ligar/desligar. O texto inicial deve ser igual ao dele. */
  collab?: CollabBinding | null;
  /** Índice do projeto (rótulos, referências, arquivos) para \\ref, \\cite e \\includegraphics. */
  getProjectIndex?: () => ProjectIndex;
  /** Atende arquivos e figuras soltos no editor. */
  onDropContent?: EditorDropHandler;
  onChange: (value: string) => void;
  onSave?: () => void;
  onCompile?: () => void;
  onSyncToPdf?: (line: number) => void;
  className?: string;
}

/** Compartilhado entre montagens: sobrevive à troca para um arquivo binário e de volta. */
const stateCache = new EditorStateCache();

export const LatexEditor = forwardRef<LatexEditorHandle, LatexEditorProps>(
  function LatexEditor(props, ref) {
    const host = useRef<HTMLDivElement>(null);
    const view = useRef<EditorView | null>(null);
    // Callbacks mais recentes, para não recriar o editor a cada render.
    const latest = useRef(props);
    latest.current = props;

    useImperativeHandle(ref, () => ({
      goToLine: (line) => view.current && goToLine(view.current, line),
      focus: () => view.current?.focus(),
      selection: () => {
        const s = view.current?.state;
        if (!s) return { from: 0, to: 0, text: '' };
        const { from, to } = s.selection.main;
        return { from, to, text: s.sliceDoc(from, to) };
      },
      setMarks: (group, marks) => view.current?.dispatch({ effects: setMarks(group, marks) }),
      wrap: (command) => {
        const v = view.current;
        if (v) {
          wrapWithCommand(command)(v);
          v.focus();
        }
      },
      wrapEnv: (env) => {
        const v = view.current;
        if (v) {
          wrapWithEnvironment(env)(v);
          v.focus();
        }
      },
      insert: (text, cursorBack) => {
        const v = view.current;
        if (v) {
          insertSnippet(text, cursorBack)(v);
          v.focus();
        }
      },
      text: () => view.current?.state.doc.toString() ?? '',
      insertAt: (pos, text) => {
        const v = view.current;
        if (v) v.dispatch({ changes: { from: Math.min(pos, v.state.doc.length), insert: text } });
      },
      goToRange: (from, to) => {
        const v = view.current;
        if (!v) return;
        const max = v.state.doc.length;
        v.dispatch({
          selection: { anchor: Math.min(from, max), head: Math.min(to, max) },
          effects: EditorView.scrollIntoView(Math.min(from, max), { y: 'center' }),
        });
        v.focus();
      },
      cursorLine: () => {
        const s = view.current?.state;
        return s ? s.doc.lineAt(s.selection.main.head).number : 1;
      },
    }));

    const buildExtensions = () =>
      createExtensions({
        dark: latest.current.dark,
        fontSize: latest.current.fontSize,
        spellLang: latest.current.spellLang,
        collab: latest.current.collab,
        getProjectIndex: () => latest.current.getProjectIndex?.() ?? EMPTY_INDEX,
        onDrop: (d, v) => latest.current.onDropContent?.(d, v) ?? false,
        callbacks: {
          onSave: () => latest.current.onSave?.(),
          onCompile: () => latest.current.onCompile?.(),
          onSyncToPdf: (line) => latest.current.onSyncToPdf?.(line),
        },
        onDocChange: (text) => latest.current.onChange(text),
      });

    // Um único EditorView; cada arquivo tem seu EditorState (salvo ao sair, restaurado ao voltar).
    useEffect(() => {
      if (!host.current) return;
      const { docKey, initialValue } = latest.current;
      // Em colaboração o estado depende da sessão atual: nunca reaproveita um guardado.
      const shared = !!latest.current.collab;
      const restored = shared ? null : stateCache.take(docKey, initialValue);
      const v = new EditorView({
        parent: host.current,
        state: restored ?? EditorState.create({ doc: initialValue, extensions: buildExtensions() }),
      });
      view.current = v;
      if (restored) {
        // Recria a configuração (callbacks desta montagem, tema e fonte atuais). Campos como
        // histórico e dobras existem nas duas configurações e mantêm seus valores.
        v.dispatch({
          effects: [
            StateEffect.reconfigure.of(buildExtensions()),
            EditorView.scrollIntoView(restored.selection.main.head, { y: 'center' }),
          ],
        });
      }
      return () => {
        if (!shared) stateCache.put(docKey, v.state);
        v.destroy();
        view.current = null;
      };
      // initialValue só é lido quando docKey muda.
    }, [props.docKey]);

    useEffect(() => {
      view.current?.dispatch({ effects: themeCompartment.reconfigure(themeExtension(props.dark)) });
    }, [props.dark]);

    useEffect(() => {
      view.current?.dispatch({
        effects: spellCompartment.reconfigure(spellExtension(props.spellLang ?? null)),
      });
    }, [props.spellLang]);

    useEffect(() => {
      view.current?.dispatch({
        effects: fontCompartment.reconfigure(fontExtension(props.fontSize)),
      });
    }, [props.fontSize]);

    return <div ref={host} className={props.className} style={{ height: '100%' }} />;
  },
);
