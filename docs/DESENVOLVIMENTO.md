<p align="center"><img src="../assets/brand/capivatex-wordmark.svg" alt="CapivaTeX" width="420"></p>

# CapivaTeX · Guia técnico

> Visão geral e instalação: [README](../README.md). Tutoriais: [index.html](index.html).

Editor LaTeX multiplataforma, offline-first, com paridade de recursos com o Overleaf como objetivo.
Desktop (Windows, macOS, Linux) e mobile (Android, iOS) via **Tauri 2**; web como **PWA**.

> **Status: Fases 1 a 5 de 6 concluídas (a 5 ainda sem teste em aparelho).** Leia a seção [Roteiro](#roteiro) para saber o que já funciona.

## Estrutura (monorepo pnpm + Turborepo)

```
apps/
  desktop/       Projeto Tauri 2 (gera desktop e, na Fase 5, Android/iOS)
    src/           Entrada React + adaptador de plataforma (invoke → Rust)
    src-tauri/     Backend Rust: projetos, detecção de motores, compilação
  web/           PWA: projetos em OPFS/IndexedDB, compilação WASM offline (texlyre-busytex)
  mobile/        Recursos específicos de mobile (Fase 5)
packages/
  core/          Tipos, contrato de plataforma, parser de log, SyncTeX, ZIP, FS sobre armazenamento chave→bytes
  editor/        CodeMirror 6 (LaTeX, autocomplete, snippets, atalhos Overleaf)
  compiler/      Backends de compilação (Tauri no desktop, BusyTeX/WASM na web)
  sync/          Sincronização (Drive, Git, Overleaf: Fase 4)
  templates/     Modelos de projeto (artigo, ABNT, IEEE, tese, beamer, currículo, carta)
  ui/            Interface React compartilhada (Tailwind 4, pdf.js, temas, i18n)
scripts/
  fetch-tectonic.mjs   Baixa o binário oficial do Tectonic como sidecar
  fetch-busytex.mjs    Baixa o motor web (TeX Live 2026 em WASM) e monta o índice de pacotes
  e2e-desktop.mjs      E2E do app desktop real (Playwright via WebView2/CDP)
  e2e-web.mjs          E2E da PWA: compila os modelos no navegador, depois sem rede
  check-templates.mjs  Compila todos os modelos com Tectonic e com pdfLaTeX (latexmk)
```

A interface é a mesma em todas as plataformas. Cada app só fornece um objeto `Platform`
(`packages/core/src/platform.ts`) com o sistema de arquivos e o compilador daquela plataforma.

## Pré-requisitos

| Ferramenta     | Versão                                                                 | Observação                                                         |
| -------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Node.js        | 24+                                                                    |                                                                    |
| pnpm           | 12+                                                                    | `corepack enable`                                                  |
| Rust           | stable                                                                 | via rustup                                                         |
| Windows        | Visual Studio Build Tools com **Desenvolvimento para desktop com C++** | `winget install Microsoft.VisualStudio.BuildTools`                 |
| Linux          | `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`     |                                                                    |
| macOS          | Xcode Command Line Tools                                               |                                                                    |
| TeX (opcional) | MiKTeX ou TeX Live                                                     | só para pdfLaTeX / XeLaTeX / LuaLaTeX; o Tectonic já vem embarcado |

> **Windows + Git Bash:** o `link` do Git/coreutils pode sombrear o `link.exe` do MSVC.
> Rode `cargo` pelo PowerShell ou pelo "Developer PowerShell for VS".

## Começando

```powershell
pnpm install
pnpm fetch:tectonic      # baixa o Tectonic 0.17 para src-tauri/binaries/
pnpm dev                 # abre o app desktop (tauri dev)
```

Outros comandos:

```powershell
pnpm fetch:busytex       # motor da versão web (~700 MB em apps/web/public/busytex, uma vez)
pnpm dev:web             # versão web em http://localhost:3000
pnpm test                # testes unitários TS (Vitest)
pnpm test:rust           # testes unitários Rust
pnpm typecheck
pnpm build:desktop       # instaladores para a plataforma atual
pnpm --filter capivatex-desktop tauri build --debug --no-bundle; pnpm e2e:desktop   # E2E no Windows
pnpm --filter capivatex-web build; pnpm e2e:web       # E2E da PWA (inclui o teste offline)
```

## Compilação

| Motor                               | Origem                                                                                       | Pacotes faltantes                                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Tectonic** (XeTeX)                | embarcado como sidecar                                                                       | baixados automaticamente do CTAN e mantidos em cache local                                                                |
| pdfLaTeX / XeLaTeX / LuaLaTeX       | MiKTeX ou TeX Live detectados no PATH                                                        | MiKTeX instala sob demanda (opção "Instalar pacotes automaticamente"); com ela desligada, o log oferece "Instalar pacote" |
| pdfLaTeX / XeLaTeX / LuaLaTeX (web) | TeX Live 2026 em WebAssembly ([texlyre-busytex](https://github.com/TeXlyre/texlyre-busytex)) | conjuntos do TeX Live baixados sob demanda e guardados para uso offline                                                   |

- Compilação roda fora da thread da UI, com o log transmitido em tempo real e tempo limite de 10 min.
- Motores do sistema usam `latexmk` (BibTeX/Biber/makeindex automáticos); sem `latexmk`, o CapivaTeX roda
  motor → BibTeX/Biber → motor ×2.
- Saída em `<projeto>/.capivatex/build/` (PDF + SyncTeX).
- O log é convertido em erros/avisos clicáveis que levam ao arquivo e à linha.

## Versão web (PWA)

- **Instalável e offline:** o service worker guarda a interface (~3,5 MB) na primeira visita. O motor LaTeX não
  entra nesse download: vem na primeira compilação e fica em cache (o `.wasm`/`.js` no Cache Storage, os pacotes
  no IndexedDB do Emscripten). Depois disso, abrir, editar e compilar funcionam sem rede.
- **Pacotes sob demanda:** o TeX Live vem em três conjuntos cumulativos, `basic` (~93 MB), `recommended` (~201 MB)
  e `extra` (~342 MB), mais o motor (~33 MB). O CapivaTeX lê `\documentclass`, `\usepackage`, temas do Beamer,
  `\bibliographystyle`, bibliotecas TikZ e idiomas do babel, e baixa só o menor conjunto que tem tudo. Se o log
  acusar um arquivo que só existe num conjunto maior, ele troca de conjunto e compila de novo.
- **Bibliografia:** BibTeX e BibLaTeX + Biber rodam no navegador, inclusive offline. A saída deles aparece em
  "Log completo".
- **Complementos:** abnTeX2, IEEEtran e o babel em português (`brazilian.ldf`, gerado de `portuges.dtx`) não estão
  em nenhum conjunto. `pnpm fetch:busytex` os baixa do CTAN (com SHA-256 conferido) para `busytex/<versão>/extras/`,
  e eles entram na compilação só quando o projeto os usa.
- **Armazenamento:** os projetos ficam no Origin Private File System. Se o navegador não permitir gravar nele,
  vão para o IndexedDB, e sem nenhum dos dois ficam só em memória (aviso no console). O app pede armazenamento
  persistente (`navigator.storage.persist()`).
- **Atualizações:** quando há uma versão nova, o indicador de versão fica vermelho e o pop-up da tela inicial oferece "Recarregar". Nada recarrega sozinho no meio da
  edição. No aplicativo de computador o mesmo indicador usa o atualizador oficial do Tauri (assinado): o `release.yml` gera os
  `.sig` e o `latest.json` com os segredos `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, e a chave pública fica em
  `tauri.conf.json`. No `.deb`/`.rpm` o aviso leva à página do Release. Sem rede, o indicador só mostra a versão instalada.
- **Deploy:** sirva `apps/web/dist` inteiro. Os assets do motor ficam em `busytex/<versão>/`, e só o índice
  `busytex/capivatex-index.json` tem nome fixo. Assim, um service worker antigo nunca mistura arquivos de versões
  diferentes do motor. O motor precisa estar na **mesma origem**, porque o worker não pode
  vir de outro domínio. `VITE_BUSYTEX_BASE` muda o caminho. Arquivos `.data` de até 342 MB não cabem no GitHub
  Pages (limite de 100 MB por arquivo).

## Modelos e pacotes

- **Novo projeto** oferece 7 modelos: artigo, trabalho acadêmico ABNT (abnTeX2), artigo IEEE (IEEEtran), tese
  com capítulos, apresentação Beamer, currículo (moderncv) e carta (KOMA-Script). Todos compilam com o Tectonic e
  com pdfLaTeX; `node scripts/check-templates.mjs` verifica isso. Na web, os 7 compilam no navegador (`pnpm e2e:web`).
- **Importar Word (.docx)**: conversor próprio em TypeScript (`packages/core/src/docx`), sem Pandoc nem binários, então roda igual no Windows, macOS e web. Converte títulos (estilos Heading/Título), negrito/itálico/sublinhado/tachado/sobrescrito/subscrito, listas aninhadas, tabelas (com `gridSpan`), imagens PNG/JPG/PDF (copiadas para `figuras/`), links, notas de rodapé, quebras de página, alterações rastreadas (mantém inserções, ignora exclusões) e equações OMML (fração, potência, índice, raiz, somatório/integral, delimitadores, funções, acentos, matrizes). **Não converte:** caixas de texto, EMF/WMF/GIF, mesclagem vertical de células, estilos de página, sumário/bibliografia automáticos, `.doc` antigo. Limites contra arquivos maliciosos: 40 MB por XML, 25 MB por imagem, 200 MB e 400 imagens no total. O resultado vira um ZIP interno que passa pelo importador de projetos (mesmas proteções). Testado com documentos Word **sintéticos** (montados nos testes) e compilado com o Tectonic; não foi testado com `.docx` reais de usuários.
- **Foto → LaTeX (OCR local)**: botão "Foto → LaTeX" na página inicial. A foto é redimensionada, passada para cinza e binarizada com limiar local (compensa sombra e iluminação desigual); depois o **Tesseract 7 (LSTM) em WebAssembly** (`tesseract.js`) reconhece o texto no próprio aparelho, em português e inglês (`tessdata_fast`). `pnpm fetch:ocr` copia o worker e o núcleo do pacote npm e baixa os dados de idioma (SHA-256 conferido) para `apps/web/public/ocr` e `apps/desktop/public/ocr` (~18 MB, ignorados pelo Git; o CI e o release já rodam o script). O texto vira rascunho LaTeX (`packages/core/src/ocr.ts`): parágrafos, hifenização de fim de linha desfeita, títulos (numerados ou em MAIÚSCULAS), listas e equações simples marcadas com `% REVISAR`. A foto original é guardada no projeto como `foto-original.*`. **Limites reais:** o Tesseract foi feito para texto **impresso**; **manuscrito** costuma sair com muitos erros, e **fórmulas** (frações, expoentes, símbolos) não são reconhecidas de verdade (só linhas simples como `F = m a`). Para matemática manuscrita seria preciso um modelo específico (por exemplo, serviços como o Mathpix, que enviam a imagem para fora e são pagos). Também aceita **PDF** (cada página é renderizada com o pdf.js e lida, até 30 páginas). Testado com texto impresso desenhado em canvas (web e desktop Windows). **Teste com um PDF real de caderno manuscrito de física (15 páginas, fórmulas à mão): o texto saiu praticamente ilegível**, então para esse tipo de material o OCR local atual **não serve**; ele só presta para texto impresso. Não testado no macOS.
- **Importar .zip**: aceita exportações do Overleaf (uma pasta raiz é removida, `__MACOSX` é ignorado). Há limites
  de 5000 arquivos e 1 GB descompactados, e proteção contra _zip slip_ e links simbólicos.
- **Pacotes** (botão na barra): lista, busca, instala e remove pacotes da distribuição (MiKTeX via `miktex packages`,
  TeX Live via `tlmgr`). Ao encontrar `File 'x.sty' not found`, o log oferece instalar o pacote que contém o arquivo.
  O Tectonic baixa pacotes sozinho e não precisa disso.

## Atalhos (estilo Overleaf)

| Ação                            | Atalho                          |
| ------------------------------- | ------------------------------- |
| Compilar                        | `Ctrl/Cmd+Enter`                |
| Salvar (e compilar, se ativado) | `Ctrl/Cmd+S`                    |
| Negrito / itálico               | `Ctrl/Cmd+B` / `Ctrl/Cmd+I`     |
| Comentar linha                  | `Ctrl/Cmd+/`                    |
| Buscar / substituir             | `Ctrl/Cmd+F`                    |
| Multicursor                     | `Alt+clique`, `Ctrl/Cmd+D`      |
| Ir do código para o PDF         | `Ctrl/Cmd+Alt+J` ou botão "PDF" |
| Ir do PDF para o código         | duplo clique no PDF             |
| Renomear / excluir na árvore    | `F2` / `Delete`                 |

## Exportar, Git, Google Drive e Overleaf

**Exportar.** Menu ⬇ na barra: _Baixar projeto (.zip)_ (só os arquivos visíveis; sem `.git` nem `.capivatex`) e
_Baixar PDF_. No desktop abre o diálogo "Salvar como" do sistema; na web é um download.

**Git (isomorphic-git, mesma implementação na web e no desktop).** Botão ⟲ "Versões": ativar Git, registrar
alterações (commit), histórico por arquivo com "Restaurar esta versão", remoto HTTPS e push/pull.

- O repositório fica em `.git` na pasta do projeto (desktop) ou no armazenamento do navegador (web); o `.git` real
  é compatível com o `git` do sistema. `.capivatex` nunca entra no repositório.
- Autenticação por token (HTTPS). O token fica **só na memória** e é esquecido ao fechar o app. SSH não é suportado.
- **Desktop:** push/pull vão direto ao servidor (plugin HTTP do Tauri, restrito a `https://`).
- **Web:** commits e histórico funcionam sempre; push/pull só funcionam com um **proxy CORS** que você informa
  (desligado por padrão). O token atravessa esse proxy: use apenas um seu ou de confiança.
- Pull exige o projeto sem alterações pendentes (faça commit antes) e mescla; conflitos no mesmo trecho são
  recusados com uma mensagem, sem sobrescrever nada.
- **Overleaf Git** (plano pago): use `https://git.overleaf.com/<id>` como remoto, usuário `git` e um token pessoal.

**Google Drive.** Botão ☁: conecta (OAuth 2.0 com PKCE) e liga o projeto a uma pasta do Drive. Sincroniza sozinho
a cada 30 s com o projeto aberto e com rede, e sob demanda. Escopo `drive.file`: o app só enxerga o que ele mesmo criou.

- Só um lado mudou → propaga (inclusive exclusões; apagar vai para a **lixeira** do Drive).
- Os dois lados mudaram o mesmo arquivo → a sua versão fica no nome original e a do Drive vira
  `arquivo (conflito Drive).tex`; nada se perde. Edição vence exclusão.
- **Você precisa criar o cliente OAuth** (o CapivaTeX não traz credenciais): Google Cloud Console → APIs → ativar a
  _Google Drive API_ → Credenciais → ID do cliente OAuth. Cadastre o redirecionamento mostrado no painel
  (web: a URL do app; desktop: tipo _Desktop_, loopback `http://127.0.0.1`). Informe o ID no painel ou em
  `VITE_GOOGLE_CLIENT_ID` (e, se o Google exigir, `VITE_GOOGLE_CLIENT_SECRET`; em apps públicos esse segredo não é
  confidencial). Os tokens ficam no `localStorage` deste aparelho. Enquanto o app não for verificado pelo Google,
  o login mostra um aviso de "app não verificado".

**Overleaf.** _Abrir no Overleaf_ cria um projeto novo lá com os seus arquivos (web: envio direto de um ZIP de até
8 MB; desktop: salva o ZIP e abre o site para você enviar). Para trazer um projeto de lá, baixe o `.zip` no
Overleaf e use o botão de importar ZIP.

## Segurança e privacidade

- O backend só lê e grava dentro de pastas de projeto registradas. Novas pastas só entram pelo seletor nativo, aberto
  pelo próprio Rust; a interface nunca envia caminhos arbitrários. Caminhos com `..`, absolutos ou que saiam da raiz por
  links simbólicos são recusados.
- **Projetos não confiáveis:** o `latexmk` roda com `-norc`, ou seja, ignora `latexmkrc`, que é código Perl.
  Todos os motores rodam sem shell-escape (`-no-shell-escape`, e `--untrusted` no Tectonic).
  Nomes de arquivo principal que pareçam opções (`-algo`) são recusados.
- Gravação atômica com arquivo temporário exclusivo + rename.
- Tempo limite de compilação mata a árvore de processos inteira (latexmk → pdflatex → bibtex).
- Sem telemetria. Na web, nada sai do navegador além do download dos assets do próprio site.

> Aviso: um documento LaTeX pode ler (`\input`) qualquer arquivo legível pelo usuário e incluí-lo no PDF.
> Como no Overleaf, abra apenas projetos de origem conhecida.

## Página inicial, modos de visão e contas

- **Modos de visão:** na barra de ferramentas, _Só código_, _Dividido_ e _Só PDF_ (no celular continuam as abas).
- **Início:** lista os projetos com local, arquivos, pastas e arquivo principal.
- **Contas:** Google Drive, GitHub, OneDrive e Overleaf. As credenciais ficam num cofre cifrado com **AES-256-GCM**; a chave vem da sua senha mestra (PBKDF2-SHA256, 600 mil iterações). A senha não é gravada nem recuperável: se esquecer, o cofre é apagado e as contas são reconectadas. Bloqueado, nada fica utilizável.
- GitHub e Overleaf são usados automaticamente no push/pull (só para o host da conta, HTTPS, porta padrão). O login OAuth do GitHub funciona no desktop; na web use um token pessoal. **A sincronização de projetos com o OneDrive ainda não existe:** a conta só fica guardada.
- Os Client IDs (GitHub, OneDrive, Google) são públicos e ficam nas configurações; você cria os aplicativos OAuth.

## Conta CapivaTeX (cadastro, login e preferências)

Uma conta opcional do aplicativo, sobre o **Supabase** (Auth + Postgres), com login por e-mail e senha ou **Google, Microsoft e GitHub**. Ela só sincroniza **preferências** (tema, fonte, idioma, modo de visão, compilação automática, autor do Git). Projetos, tokens e o cofre local **nunca** são enviados.

1. Crie um projeto no Supabase e rode [`supabase/schema.sql`](../supabase/schema.sql) (tabela `user_settings` com RLS por usuário).
2. Em _Authentication → Providers_, ative e-mail e os provedores desejados; em _URL Configuration_, libere os endereços de retorno (o site e o app).
3. Informe `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no build, ou preencha na página **Contas** do app. A chave _anon_ é pública; quem protege os dados é a RLS.
4. As páginas de cadastro, entrar, recuperar senha e conta ficam em [`apps/site`](../apps/site) (`pnpm --filter capivatex-site build`). Edite `public/config.js` (URL, chave e endereço do app) e copie `dist/` para o repositório do site (ex.: `capivatech.github.io`). Nada é publicado automaticamente.

A sessão fica dentro do cofre criptografado; a edição mais recente vence entre aparelhos. Site: para fixar a CSP no seu projeto, rode `CAPIVATEX_SUPABASE_URL=https://SEU.supabase.co pnpm --filter capivatex-site build`. O GitHub Pages não permite cabeçalhos HTTP; por isso as páginas se escondem dentro de iframes (`guard.js`) em vez de usar `frame-ancestors`. No app desktop, libere `http://127.0.0.1` nas URLs de retorno do Supabase (login social por loopback).

Testes: `pnpm vitest run`, `node scripts/e2e-site.mjs` e `node scripts/e2e-web.mjs` (inclui a seção de conta), todos contra um servidor Supabase **falso**. **Não testado contra um Supabase real nem com logins sociais reais.**

## GitHub e Overleaf na página inicial

O botão **GitHub / Overleaf** (ao lado de "Novo projeto") baixa projetos para o app:

- **GitHub:** lista os repositórios da conta conectada, **privados inclusive**, com filtro por nome e um clique para baixar. Para aparecerem os privados, o token precisa de permissão para eles (o login OAuth do desktop pede o escopo `repo`; na web, um token pessoal com acesso aos repositórios). O token só vai para `api.github.com` e `github.com`.
- **Overleaf:** não existe como listar projetos por login, então você cola o link de cada projeto uma vez (ficam guardados só neste aparelho). Depois baixa com um clique e sincroniza pelo diálogo Git, com o token da conta Overleaf. Exige plano pago do Overleaf (Git).
- Baixar cria um projeto novo e o abre; push e pull usam o token da conta automaticamente. Se o download falhar, sobra um projeto vazio que o app não apaga sozinho.
- **Na web**, baixar (clonar) exige um proxy CORS HTTPS de confiança, como os demais recursos Git; **no desktop** não precisa. Listar o GitHub funciona nos dois.
- **Testado** com servidor Git real local e API simulada. **Não testado** contra o GitHub e o Overleaf de verdade (precisa de um token seu).

## macOS

- **Web:** a PWA funciona no Safari e no Chrome do Mac sem instalar nada.
- **Aplicativo:** o workflow `release.yml` gera o `.dmg` para Apple Silicon e Intel e o publica nas Releases (precisa de runner macOS: o GitHub Actions fornece). Requer macOS 11 ou mais novo.
- **TeX do sistema:** aplicativos abertos pelo Finder não herdam o PATH do terminal; por isso o app acrescenta `/Library/TeX/texbin` (MacTeX/BasicTeX), `/opt/homebrew/bin` e `/usr/local/bin` ao PATH ao iniciar. O Tectonic embarcado funciona sem instalar nada.
- **Atalhos:** o editor usa ⌘ no lugar de Ctrl (⌘S salvar, ⌘Enter compilar, ⌘B negrito…); os rótulos mudam sozinhos.
- **Sem assinatura/notarização:** enquanto você não cadastrar os segredos da Apple (veja `release.yml`), o macOS bloqueia o app baixado ("desenvolvedor não identificado" ou, em Mac com chip Apple, "está danificado"). Para abrir mesmo assim: `xattr -cr /Applications/CapivaTeX.app` e abra de novo. Só uma conta Apple Developer (paga) com notarização elimina o aviso.
- **Não testado:** não há Mac disponível aqui. A lógica do PATH tem teste unitário, mas o build, o `.dmg` e a execução no macOS nunca foram rodados.

## Histórico, revisão, ortografia e edição

- **Histórico de versões** (botão do relógio): versões nomeadas e automáticas (ao compilar, no máximo uma a cada 5 min, só se algo mudou). Mostra o diff linha a linha contra o estado atual e restaura o projeto todo ou um arquivo; antes de restaurar, o estado atual vira uma versão ("Antes de restaurar"). Guardado no IndexedDB do aparelho, fora da pasta do projeto: não vai para o ZIP nem para o Git.
- **Comentários e sugestões:** selecione um trecho e use Comentar ou Sugerir. Trechos ficam destacados, com respostas, resolver/reabrir e Aceitar/Rejeitar (aceitar aplica a troca no texto). O trecho é reencontrado pelo texto se o arquivo mudar. Também fica no IndexedDB, **não** em `.capivatex/review.json` como o plano original previa: a pasta interna é invisível para o sistema de arquivos do app, e a revisão não viaja com o projeto.
- **Controle de alterações:** as sugestões fazem esse papel; para ver tudo o que mudou entre duas versões use o diff do histórico. Não há modo que transforma cada digitação em sugestão.
- **Ortografia:** usa o corretor do navegador/WebView (botão ABC: pt-BR, en-US, desligado), sem dicionários embutidos, e só na prosa: comandos, fórmulas, comentários e argumentos como `\cite{}` são excluídos. Depende de o sistema ter o dicionário do idioma. Um corretor próprio com `nspell` foi descartado: o dicionário português leva ~9 s e ~1,6 GB.
- **Editor visual leve:** barra de formatação (negrito, itálico, sublinhado, seção, listas, fórmula, citação), painel de estrutura (seções) e pré-visualização de fórmulas com KaTeX ao passar o mouse (carregada sob demanda). Não é um editor WYSIWYG.

- **Colaboração em tempo real (botão de pessoas):** edição simultânea com Yjs e **WebRTC ponto a ponto** (`y-webrtc`): o texto vai direto entre os computadores, sem servidor de dados. O anfitrião informa um servidor de sinalização `wss://…` (só ajuda a se encontrarem; `ws://` só em localhost), gera um convite e o passa a quem vai colaborar; o convidado cola o código e os arquivos de texto do anfitrião substituem os de mesmo nome no projeto aberto dele. A sala é aleatória e a senha do convite criptografa a sinalização. Cursores e seleções dos colegas aparecem no editor; desfazer só desfaz o que você digitou. Limites: só arquivos de texto (até 300, 2 MB cada), nada em pastas ocultas; binários (imagens) não sincronizam; **não há servidor de sinalização embutido** (use um seu: o pacote `y-webrtc` traz `bin/server.js`, que é o que o E2E usa); o convidado precisa de NAT que permita WebRTC (sem servidor TURN pode falhar em redes restritas); quem tem o convite edita os arquivos de texto. Para o desktop o CSP agora permite `wss:` para esses servidores.

## CI e instaladores

O CI roda formato, typecheck, testes, build, **E2E no Chromium (Playwright) contra servidores simulados** e os testes Rust (o E2E de colaboração roda dois navegadores com WebRTC real). O workflow de release assina os instaladores **se** os segredos existirem (lista no topo de `.github/workflows/release.yml`: certificado do Windows, certificado/notarização da Apple, chave do updater); sem eles o build sai sem assinatura. A assinatura e o job de E2E no CI **não foram executados** (dependem do GitHub e de certificados).

## Roteiro

- [x] **Fase 1:** monorepo, editor CodeMirror, visualizador pdf.js (zoom, busca), compilação local no desktop
      (Tectonic embarcado + MiKTeX/TeX Live), log clicável, autosave/autocompilação, temas, PT-BR/EN, layout em abas no celular
- [x] **Fase 2:** gerenciador de arquivos completo (criar, renomear, arrastar e soltar, upload), templates
      (artigo, ABNT, IEEE, tese, beamer, currículo, carta), importação de ZIP, gerenciador de pacotes CTAN, SyncTeX bidirecional
- [x] **Fase 3:** PWA instalável, OPFS + IndexedDB, compilação WASM offline (TeX Live 2026) com pacotes sob demanda
- [x] **Fase 4:** Google Drive (OAuth PKCE, sincronização bidirecional), exportação ZIP/PDF, Git (isomorphic-git), Overleaf
      (ZIP, "Abrir no Overleaf", Git)
- [x] **Fase 5:** Android (APK gerado, front web com motor WASM no WebView) e UI adaptada a toque. Falta validar em aparelho/emulador e iOS (precisa de macOS)
- [~] **Fase 6:** feitos: histórico com diff, comentários/sugestões, editor visual leve, ortografia, Playwright no CI, assinatura
  opcional dos instaladores, colaboração P2P (Yjs + WebRTC). Falta: polimento

## Limitações conhecidas

- O Tectonic implementa só o XeTeX. Para pdfLaTeX/LuaLaTeX é preciso MiKTeX ou TeX Live.
- Na web, a primeira compilação de cada conjunto baixa de 125 MB (basic + motor) a 375 MB (extra + motor).
- Na web, só estão disponíveis os pacotes dos conjuntos do BusyTeX e os complementos listados. Não há instalação
  de pacotes avulsos do CTAN.
- Na web não há shell-escape (minted, `\write18`), e o Tectonic não roda no navegador.
- O Tectonic não tem binários para Android/iOS; no mobile a compilação usa o motor WASM (texlyre-busytex) no WebView.
- Android: o APK de debug tem ~700 MB (embute o TeX Live); a exclusão de arquivos é definitiva (sem lixeira) e "Abrir pasta" não funciona. O emulador x86_64 exige aceleração (WHPX/driver do emulador) e o app ainda não rodou nele.
- Build Android: `JAVA_HOME`, `ANDROID_HOME` e `NDK_HOME` definidos, depois `pnpm --filter capivatex-desktop tauri android build --debug --target x86_64 --apk`.
- No Windows, `latexmk` exige Perl. Sem Perl, o CapivaTeX roda a sequência manual (motor → BibTeX/Biber → motor ×2).
- Desfazer e cursor são preservados ao trocar de arquivo, mas não entre sessões do app.
- O suporte a TeX Live (`tlmgr`) segue a documentação, mas só foi testado com MiKTeX.
- Excluir envia para a lixeira do sistema no desktop; na versão web a exclusão é definitiva.
- Drive: a sincronização compara conteúdo (SHA-256/MD5) e não detecta renomeações (vira excluir + criar); pastas
  vazias não são sincronizadas; arquivos nativos do Google (Docs/Sheets) são ignorados. Testado só contra um servidor
  Drive simulado: nunca contra o Google real, pois o cliente OAuth precisa ser criado por você.
- Segurança do Drive/Git: os tokens do Drive ficam no `localStorage` (texto claro, escopo `drive.file`); no desktop
  o plugin HTTP aceita qualquer host `https://` (necessário para GitLab/Gitea próprios). Importar ZIP descarta `.git` e
  `.capivatex` (um `.git/config` alheio poderia apontar seu token para outro servidor); o host que receberá o token
  aparece no painel antes do push/pull.
- Git: sem SSH, sem submódulos/LFS, sem resolução visual de conflitos; o histórico mostra os 50 commits mais recentes.
- Os instaladores são gerados pelo `release.yml` e as atualizações são assinadas para o atualizador do Tauri; falta a assinatura do sistema (certificado do Windows e conta Apple Developer com notarização).

## Licença

CapivaTeX é software livre sob a **GNU Affero General Public License v3.0 ou posterior** ([LICENSE](../LICENSE)).
A versão web usa o [texlyre-busytex](https://github.com/TeXlyre/texlyre-busytex) (AGPL-3.0). Quem oferecer uma
versão modificada como serviço na rede precisa disponibilizar o código-fonte. O TeX Live e os pacotes do CTAN
mantêm as próprias licenças (em geral LPPL).
