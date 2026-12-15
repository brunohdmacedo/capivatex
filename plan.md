# CapivaTeX - Plano de Implementação

## Visão Geral

Editor LaTeX completo multiplataforma (Tauri 2 + React + TypeScript + Vite), equivalente ao Overleaf, com suporte offline-first.

## Arquitetura de Monorepo

```
capivatex/
├── packages/
│   ├── core/           # Núcleo de processamento LaTeX, compilação, SyncTeX
│   ├── editor/         # Editor CodeMirror 6 com destaque LaTeX, autocomplete, snippets
│   ├── compiler/       # Motor de compilação (Tectonic nativo, WASM SwiftLaTeX)
│   ├── sync/           # Sincronização Git, Yjs colaboração, Google Drive
│   └── ui/             # Componentes UI compartilhados (Tailwind + shadcn/ui)
├── apps/
│   ├── desktop/        # Aplicativo desktop Windows/macOS/Linux (Tauri)
│   ├── mobile/         # Aplicativo mobile (Tauri com React para Android/iOS)
│   └── web/            # PWA web (Vite + React + service worker)
├── .claude/            # Configurações ECC
└── docs/               # Documentação
```

## Fase 1: Estrutura do Projeto + Editor + Visualizador PDF + Compilação Local (Desktop)

### Objetivos

- Esqueleto do monorepo com Turborepo/Nx
- Aplicativo desktop Tauri 2 funcionando
- Editor CodeMirror 6 com realce (highlighting) LaTeX, autocomplete básico
- Visualizador PDF básico (PDF.js)
- Motor de compilação Tectonic embarcado

### Arquivos a Criar

1. `package.json` na raiz (workspaces)
2. `turbo.json` ou `nx.json` para build ci
3. `packages/core/` - motor de compilação básico
4. `packages/editor/` - CodeMirror 6 configuração LaTeX
5. `packages/compiler/` - wrapper Tectonic
6. `apps/desktop/` - configuração Tauri 2
7. `apps/desktop/tauri.conf.json` - configuração Tauri

### Dependências Principais

- `@tauri-apps/api` - APIs nativas
- `@codemirror/lang-tex` - linguagem LaTeX para CodeMirror
- `@codemirror/autocomplete` - autocomplete
- `@codemirror/language` - realce de sintaxe
- `pdfjs-dist` - visualizador PDF
- `tectonic` ou motor de compilação próprio
- `tailwindcss` + `@shadcn/ui` - UI

### Interfaces TypeScript Críticas

```typescript
// packages/core/src/types.ts
export interface CompilationResult {
  success: boolean;
  pdfBase64: string;
  log: string;
  errors: CompilationError[];
}

export interface CompilationError {
  message: string;
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'info';
}

// packages/editor/src/types.ts
export interface EditorState {
  value: string;
  head: Position;
  anchor: Position;
  mode: string;
}

// apps/desktop/src/types.ts
export interface AppState {
  isCompiling: boolean;
  compilationProgress: number;
  selectedFile: string | null;
  projectPath: string | null;
}
```

### Testes Necessários

- Testes unitários para motor de compilação (documentos pequenos)
- Teste de inicialização do editor CodeMirror com tema LaTeX
- Teste de renderização PDF.js básica

### Critérios de Validação

- [ ] `npm run build` bem-sucedido para todas as workspaces
- [ ] `npm run tauri dev` inicia o aplicativo desktop
- [ ] CodeMirror inicia com realce LaTeX funcional
- [ ] Documento de exemplo (artigo simples) compila com Tectonic
- [ ] Visualizador PDF abre o PDF compilado

### Riscos e Mitigações

- **Risco**: Tectonic ter dependências complexas
  - **Mitigação**: Usar versão Docker ou binary pré-compilado; ter fallback para LuaLaTeX
- **Risco**: CodeMirror 6 configuração complexa
  - **Mitigação**: Começar com configuração mínima, incrementar recursos
- **Risco**: Tauri 2 compatibilidade
  - **Mitigação**: Testar em Windows primeiro, depois macOS/Linux

---

_Próxima fase: Gerenciador de arquivos, templates, pacotes automáticos, SyncTeX_
