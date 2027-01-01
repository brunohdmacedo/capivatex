<p align="center"><img src="assets/brand/capivatex-wordmark.svg" alt="CapivaTeX" width="420"></p>

<p align="center">
  <strong>Editor LaTeX que funciona no computador, no navegador e sem internet.</strong><br>
  Código livre (AGPL-3.0) · sem telemetria · seus arquivos ficam com você
</p>

<p align="center">
  <a href="docs/index.html">Página de apresentação e tutoriais</a> ·
  <a href="docs/DESENVOLVIMENTO.md">Guia técnico</a> ·
  <a href="LICENSE">Licença</a>
</p>

---

## O que é

O **CapivaTeX** é um editor de documentos LaTeX com a comodidade do Overleaf (editor, PDF ao lado, erros clicáveis, modelos, colaboração), mas que **roda na sua máquina**: abre projetos em pastas normais, compila offline e só usa a rede para o que você pedir (Git, Google Drive, colaboração).

- **Desktop** (Windows, macOS, Linux) com [Tauri 2](https://tauri.app).
- **Web (PWA)**, instalável, com o TeX Live compilado em WebAssembly: compila no navegador, inclusive offline depois da primeira vez.
- **Android** (experimental, ainda sem teste em aparelho).

## Por que usar

| Você quer…                 | No CapivaTeX                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------- |
| Trabalhar sem internet     | Tectonic embarcado (desktop) e TeX Live em WASM (web) compilam offline                        |
| Não depender de plano pago | Tudo é gratuito e de código aberto; histórico, revisão e colaboração incluídos                |
| Ficar dono dos arquivos    | Projetos são pastas comuns no disco; Git real (`.git`) compatível com o `git` do sistema      |
| Privacidade                | Sem telemetria; tokens num cofre cifrado (AES-256-GCM); colaboração direta entre pessoas      |
| Modelos prontos            | ABNT, IEEE, ACM, Elsevier, ACS, AMS, tese, relatório, Beamer, pôster, currículo, carta, prova |
| Trazer e levar projetos    | Importa/exporta ZIP do Overleaf; baixa repositórios do GitHub (privados também) e do Overleaf |

## Recursos

- **Editor** CodeMirror 6: autocompletar, snippets, atalhos estilo Overleaf, multicursor, barra de formatação e prévia de fórmulas.
- **PDF** com zoom, busca e **SyncTeX nos dois sentidos** (código ↔ PDF). Modos _Só código_, _Dividido_ e _Só PDF_.
- **Erros clicáveis**: o log vira lista de erros/avisos que levam à linha.
- **Motores:** Tectonic embarcado; pdfLaTeX, XeLaTeX e LuaLaTeX com MiKTeX/TeX Live; BibTeX e Biber.
- **Pacotes:** gerenciador de pacotes (MiKTeX/TeX Live) e oferta de instalar o pacote que falta.
- **Histórico de versões** com diff linha a linha e restauração; **comentários e sugestões**; **ortografia** pt-BR/en-US.
- **Colaboração em tempo real** ponto a ponto (Yjs + WebRTC), com cursores dos colegas.
- **Importar Word (.docx):** converte títulos, formatação, listas, tabelas, figuras, links, notas de rodapé e equações em um projeto LaTeX, igual no Windows, macOS e web. A conversão é um ponto de partida: revise o resultado.
- **Figuras no projeto:** clicar numa figura no painel de arquivos mostra a imagem (PNG, JPG, WebP, SVG, GIF, BMP, AVIF, TIFF, JPEG XL) ou abre o PDF. O formato é reconhecido pelo conteúdo do arquivo. Figuras que o LaTeX não inclui direto (WebP, SVG, JPEG XL, GIF, BMP, TIFF, AVIF) ganham uma cópia `.png` ao serem enviadas ou soltas no editor, e o `\includegraphics` inserido aponta para ela. HEIC/HEIF só abre em navegadores que o leem.
- **Foto → LaTeX (OCR local):** lê uma foto de caderno ou página impressa com o Tesseract em WebAssembly e cria um rascunho LaTeX para revisar. A imagem não sai do aparelho. Aceita PNG, JPG, WebP, SVG, GIF, BMP, TIFF, AVIF, JPEG XL e PDF. Funciona com texto impresso; **manuscrito e equações à mão não são lidos de forma útil** (testado com um caderno de física real).
- **Corrigir erros:** o painel de log explica cada erro ou aviso em português e oferece o botão **Corrigir** quando há conserto automático.
- **Integração com o BrUMaRe:** figuras do BrUMaRe chegam ao projeto em duas pastas, a imagem em `brumare/figure/` e o ambiente `figure` completo (legenda, rótulo e fonte) em `brumare/tex/`, que lê a imagem de `brumare/figure/`; `\brumare{nome}` usa os ajustes do BrUMaRe, e arquivo com o mesmo nome substitui o anterior (projetos com `figuras/brumare` são migrados ao compilar); o envio ao CapivaTeX instalado passa por uma ponte local (`127.0.0.1`, portas 47831–47835). O menu **Site** da tela inicial abre o site, o GitHub e o BrUMaRe (o aplicativo instalado, se houver).
- **Atualização com um clique:** o rodapé da tela inicial e a barra de status do editor mostram a versão: verde, "atualizado"; vermelho, a versão nova com **Baixar e instalar**. Na tela inicial, um pop-up avisa quando a versão instalada não é a mais nova. No Windows, no macOS e no AppImage do Linux a atualização é assinada (Tauri updater, `latest.json` no Release); no `.deb` e no `.rpm` o aviso leva à página de download; na web, pede para recarregar.
- **Sobre e novidades:** o rodapé da página inicial abre a janela com o autor e o histórico de atualizações. A mesma lista aparece em `docs/novidades.html`; a fonte única é `docs/changelog.json` (depois de editar, rode `pnpm sync:changelog`).
- **Leitura de manuscrito por IA (opcional, desligada por padrão):** marque a caixa ao lado de _Foto → LaTeX_ e informe a **sua** chave da API da Anthropic. Aí as páginas **são enviadas** à API para transcrição; a chave fica só na memória e some ao fechar o app. Sem a opção, nada sai do aparelho.
- **Sincronização:** Git (isomorphic-git), Google Drive, exportação ZIP/PDF, Overleaf (ZIP e Git). Um projeto local pode ser **vinculado a um projeto do Overleaf** pelo menu Exportar (Vincular ao Overleaf…), ou enviado como novo com "Abrir no Overleaf" e vinculado em seguida; o vínculo usa o Git Integration do Overleaf.
- **Contas** com cofre criptografado (Google Drive, GitHub, OneDrive\*, Overleaf) e **página inicial** com projetos, modelos e busca.
- **Português e inglês**, temas claro/escuro.

\* A conta do OneDrive fica guardada, mas a sincronização com ele ainda não existe.

## Começando

### Usar

- **Windows:** instale o `.exe` ou o `.msi` da aba [**Releases**](https://github.com/brunohdmacedo/capivatex/releases) (sem assinatura digital do Windows: o SmartScreen pode mostrar um aviso).
- **macOS:** baixe o `.dmg` das [Releases](https://github.com/brunohdmacedo/capivatex/releases) (`aarch64` para Apple Silicon, `x64` para Intel). Sem assinatura da Apple, se o macOS disser que o app está danificado, rode `xattr -cr /Applications/CapivaTeX.app` e abra de novo (veja [macOS](docs/DESENVOLVIMENTO.md#macos)).
- **Linux:** `.AppImage`, `.deb` ou `.rpm` nas Releases.
- **Web:** `pnpm --filter capivatex-web build` e sirva `apps/web/dist` (precisa do motor, veja o guia técnico).

Abra o app, clique em **Novo projeto**, escolha um modelo e aperte `Ctrl+Enter` para compilar. Passo a passo completo em [`docs/index.html`](docs/index.html).

### Desenvolver

Pré-requisitos: Node 24+, pnpm, Rust estável e, no Windows, o Visual Studio Build Tools (C++).

```powershell
git clone https://github.com/brunohdmacedo/capivatex.git
cd capivatex
pnpm install
pnpm fetch:tectonic   # baixa o Tectonic (sidecar)
pnpm fetch:ocr        # dados do OCR (Foto → LaTeX), ~18 MB
pnpm dev              # abre o app desktop
```

Outros comandos: `pnpm dev:web`, `pnpm test`, `pnpm typecheck`, `pnpm build:desktop`. Todos estão no [guia técnico](docs/DESENVOLVIMENTO.md).

## Estrutura do repositório

```
apps/
  desktop/    App Tauri 2 (Rust + shell React)
  web/        PWA com motor LaTeX em WebAssembly
  site/       Páginas de cadastro/login da conta CapivaTeX (Supabase)
packages/
  core/       Contrato de plataforma, parser de log, SyncTeX, ZIP, cofre
  editor/     CodeMirror 6 (LaTeX, colaboração)
  compiler/   Backends de compilação
  sync/       Git, Drive, listas do GitHub/Overleaf
  templates/  Modelos de projeto
  ui/         Interface React compartilhada
docs/         Página de apresentação, tutoriais e guia técnico
scripts/      Download de motores, testes E2E, verificação de modelos
supabase/     Esquema do banco da conta opcional
.github/      CI e workflow de release
```

## Qualidade e estado atual

- Testes unitários (Vitest e Cargo) e E2E com Playwright (web, desktop, colaboração e site) rodam no CI.
- **Não testado:** macOS, Android em aparelho/iOS, GitHub/Overleaf/Google/Supabase reais (só servidores simulados), assinatura e notarização dos instaladores. A lista completa está em [Limitações conhecidas](docs/DESENVOLVIMENTO.md#limita%C3%A7%C3%B5es-conhecidas).

## Privacidade e segurança

Sem telemetria. O app só lê e grava dentro das pastas de projeto que você abriu, compila sem _shell-escape_ e ignora `latexmkrc`. Tokens ficam num cofre protegido por senha mestra e só são enviados ao serviço correspondente, por HTTPS. Detalhes em [Segurança e privacidade](docs/DESENVOLVIMENTO.md#seguran%C3%A7a-e-privacidade). Abra apenas projetos LaTeX de origem conhecida.

## Licença

**GNU AGPL-3.0 ou posterior** ([LICENSE](LICENSE)). A versão web usa o [texlyre-busytex](https://github.com/TeXlyre/texlyre-busytex) (AGPL-3.0). TeX Live e pacotes do CTAN mantêm suas licenças (em geral LPPL).
