// GERADO por scripts/sync-changelog.mjs a partir de docs/changelog.json. Não edite à mão.
export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  scope: ('app' | 'site')[];
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: 'v1.17.5',
    date: '2027-01-02',
    title: 'Vincular ao Overleaf: correção do wrong branch',
    scope: ['app'],
    items: [
      "Vincular ao Overleaf: corrigido o 'wrong branch' na raiz. Ao buscar o projeto, o Git falhava com 'Could not find HEAD' porque o servidor não anuncia o HEAD; o CapivaTeX entendia isso como 'projeto sem master' e tentava criar um master novo, que o Overleaf recusa. Agora ele lê o ramo master que a busca já trouxe e envia por cima do histórico dele.",
      "Testado de ponta a ponta com um servidor Git real que exige o usuário 'git': projeto com conteúdo (recusa sem Substituir; com Substituir o artigo chega), projeto vazio (o primeiro envio cria o ramo) e token errado.",
      'Puxar e a sincronização automática do Overleaf também passam a enxergar o master nesses servidores.',
    ],
  },
  {
    version: 'v1.17.4',
    date: '2027-01-02',
    title: 'Vincular ao Overleaf: usuário git no envio',
    scope: ['app'],
    items: [
      "Vincular ao Overleaf: corrigido o erro 'wrong branch' ao enviar com o token digitado no diálogo. O Git do Overleaf exige o usuário 'git' com o token como senha; sem isso ele tratava o acesso como anônimo, via o projeto vazio e recusava o envio. Agora o usuário 'git' é usado sempre que o remoto é git.overleaf.com.",
    ],
  },
  {
    version: 'v1.17.3',
    date: '2027-01-02',
    title: 'Vincular ao Overleaf: diagnóstico do envio',
    scope: ['app'],
    items: [
      "Vincular ao Overleaf: se o envio for recusado, a mensagem agora traz o estado do envio entre colchetes (ramo local, ramo do Overleaf, se 'substituir' estava ligado), o que permite achar a causa.",
      "O envio sempre busca o projeto do Overleaf antes de enviar e, com 'Substituir' marcado, coloca o conteúdo daqui por cima do histórico dele.",
      "Quando o Overleaf recusa por histórico diferente, a caixa 'Substituir' fica marcada sozinha para a próxima tentativa.",
    ],
  },
  {
    version: 'v1.17.2',
    date: '2027-01-02',
    title: 'Vincular ao Overleaf: projeto vazio e mensagens por etapa',
    scope: ['app'],
    items: [
      "Vincular ao Overleaf: projeto novo ou vazio no Overleaf (sem o ramo master ainda) não gera mais o erro 'Could not find master'; o CapivaTeX cria o ramo no primeiro envio. O mesmo vale para puxar.",
      'Se o vínculo falhar, a mensagem agora diz a etapa (ao preparar o Git, ao registrar os arquivos ou ao enviar ao Overleaf).',
    ],
  },
  {
    version: 'v1.17.1',
    date: '2027-01-01',
    title: 'Vincular ao Overleaf sem envio forçado',
    scope: ['app'],
    items: [
      "Corrigido o erro 'refs/heads/master: wrong branch' ao vincular com a caixa Substituir marcada: o Overleaf não aceita envio forçado. Agora o CapivaTeX busca o projeto do Overleaf e cria um commit novo, com o conteúdo daqui, por cima do histórico dele; o envio passa a ser um avanço normal e é aceito.",
      'Se o Overleaf recusar um envio por histórico diferente, a mensagem agora explica o que fazer (marcar Substituir ao vincular ou puxar antes).',
    ],
  },
  {
    version: 'v1.17.0',
    date: '2027-01-01',
    title: 'Vincular o projeto local ao Overleaf',
    scope: ['app'],
    items: [
      "Vincular ao Overleaf: no menu Exportar, 'Vincular ao Overleaf…' liga o projeto local a um projeto do Overleaf (endereço ou código). Ativa o Git, passa para o ramo master (o único que o Overleaf sincroniza), registra tudo e envia. Se a conta do Overleaf estiver conectada, usa o token dela; senão, você informa o token na hora.",
      "Enviar como novo e manter ligado: 'Abrir no Overleaf' cria o projeto lá e em seguida pergunta o endereço dele para vincular. Como os arquivos são os mesmos, o envio já pode substituir o conteúdo criado (caixa marcada); nos demais casos ela vem desmarcada e, se o Overleaf já tiver conteúdo próprio, o envio é recusado em vez de sobrescrever.",
      "Depois de vinculado, o selo 'Overleaf' no editor mostra o estado (sincronizando, sincronizado ou erro) e a sincronização automática continua a cada poucos segundos; o botão Versões (Git) mostra as alterações pendentes e permite enviar e puxar.",
      'Puxar e enviar num projeto do Overleaf agora usam o ramo master do servidor mesmo quando o ramo local tem outro nome.',
    ],
  },
  {
    version: 'v1.16.1',
    date: '2026-12-30',
    title: 'Figura e .tex do BrUMaRe atualizam sozinhos',
    scope: ['app'],
    items: [
      'Quando o BrUMaRe envia de novo uma figura com o mesmo nome, a figura aberta no CapivaTeX é lida outra vez na hora (antes continuava mostrando a antiga) e o .tex aberto também é atualizado sozinho.',
      'A figura aberta não fecha mais quando a pasta é relida.',
      'O botão Atualizar da árvore agora relê do disco a árvore, os arquivos abertos sem edição e a lista de \\brumare{…} citados (antes só refazia os nomes da árvore). O mesmo vale ao voltar para a janela do CapivaTeX.',
      'O editor só é recarregado se o texto do arquivo mudou, então voltar para a janela não faz perder o cursor nem a posição de rolagem.',
    ],
  },
  {
    version: 'v1.16.0',
    date: '2026-12-30',
    title: 'BrUMaRe: figura em brumare/figure e .tex em brumare/tex',
    scope: ['app'],
    items: [
      'O que o BrUMaRe envia agora fica em duas pastas: a imagem em brumare/figure e o .tex (ambiente figure com legenda, rótulo, fonte e largura) em brumare/tex. O .tex lê a imagem de brumare/figure e \\brumare{nome} usa o .tex de brumare/tex.',
      'Se o BrUMaRe enviar de novo um arquivo com o mesmo nome, o mais novo substitui o anterior.',
      'Projetos que já tinham a pasta figuras/brumare são migrados sozinhos na próxima compilação: imagens para brumare/figure, .tex para brumare/tex (com o caminho da imagem corrigido) e a definição antiga de \\brumare é atualizada.',
      'Funciona também com o BrUMaRe antigo: se um .tex chegar apontando para figuras/brumare, o CapivaTeX corrige o caminho da imagem para brumare/figure antes de compilar.',
    ],
  },
  {
    version: 'v1.15.0',
    date: '2026-12-30',
    title: 'Leitura de figuras: PNG, JPG, WebP, SVG, PDF, JPEG XL e mais',
    scope: ['app'],
    items: [
      'Ao clicar numa figura no painel de arquivos, o editor agora mostra a imagem (antes aparecia "Arquivo binário"): PNG, JPG/JPEG, WebP, SVG, GIF, BMP, AVIF, TIFF e o novo JPEG XL (.jxl). PDFs abrem no leitor do próprio CapivaTeX. O cabeçalho mostra formato, dimensões e tamanho, com Tamanho real/Ajustar e um botão que copia o \\includegraphics.',
      'O formato é reconhecido pelo conteúdo do arquivo, não só pela extensão: foto sem extensão ou com extensão errada também abre.',
      'Enviar ou soltar uma figura que o LaTeX não inclui direto (WebP, SVG, JPEG XL, GIF, BMP, TIFF, AVIF) guarda o original e cria uma cópia .png ao lado; o trecho inserido no texto já aponta para o .png.',
      '"Foto → LaTeX" lê os mesmos formatos (inclusive SVG, JPEG XL e TIFF); a foto original entra no projeto como PNG quando o LaTeX não aceita o formato.',
      'HEIC/HEIF só abre em navegadores que o leem (Safari); nos outros o programa avisa para exportar como JPG ou PNG.',
    ],
  },
  {
    version: 'v1.14.2',
    date: '2026-12-25',
    title: '\\brumare segue o .tex do BrUMaRe; pastas atualizam e exclusão de verdade',
    scope: ['app'],
    items: [
      'A figura citada com \\brumare{nome} agora aparece como o BrUMaRe a montou (largura, legenda, rótulo e fonte do arquivo .tex enviado). Ao compilar, o CapivaTeX troca a definição antiga de \\brumare (só a imagem) pela atual e, se o projeto cita \\brumare sem defini-lo, acrescenta a definição e o graphicx no arquivo principal.',
      'A árvore de pastas se atualiza sozinha ao voltar para a janela do CapivaTeX, e arquivos abertos são recarregados quando o BrUMaRe envia uma figura de mesmo nome.',
      'Quando o BrUMaRe envia dois arquivos com o mesmo nome, vale o mais novo.',
      'Apagar no CapivaTeX remove o arquivo da pasta do projeto: vai para a lixeira do sistema e, se o sistema não tiver lixeira, é apagado de vez.',
    ],
  },
  {
    version: 'v1.14.1',
    date: '2026-12-23',
    title: 'Documentação atualizada',
    scope: ['app'],
    items: [
      'README e guia técnico atualizados: instaladores de Windows, macOS e Linux nas Releases, atualização assinada e indicador de versão, integração com o BrUMaRe, botão Corrigir e o menu Site.',
    ],
  },
  {
    version: 'v1.14.0',
    date: '2026-12-22',
    title: 'Versão no rodapé e pop-up de atualização na tela inicial',
    scope: ['app'],
    items: [
      'Rodapé da tela inicial e barra de status do editor mostram a versão instalada: verde ("atualizado") ou vermelho com a versão nova e o botão para instalar. O botão de seta confere de novo.',
      'Tela inicial: quando a versão instalada não é a mais nova, aparece um pop-up com a versão instalada e a nova, com "Baixar e instalar" (ou "Recarregar" na web) e "Agora não". Ele não volta na mesma sessão para a mesma versão.',
    ],
  },
  {
    version: 'v1.13.1',
    date: '2026-12-22',
    title: 'Indicador de versão não cobre mais o editor',
    scope: ['app'],
    items: [
      'Corrigido: no editor, o indicador de versão flutuante cobria o fim da lista de estrutura e bloqueava cliques. Agora ele fica dentro da barra de status, no canto inferior esquerdo; na tela inicial continua flutuante.',
    ],
  },
  {
    version: 'v1.13.0',
    date: '2026-12-22',
    title: 'Indicador de versão e atualização assinada',
    scope: ['app'],
    items: [
      'Indicador de versão no canto inferior esquerdo: verde com a versão instalada quando está atualizado; vermelho com a versão nova quando há atualização, e basta clicar para baixar e instalar. O botão de seta confere de novo. Na web, o indicador mostra a versão e avisa para recarregar quando há versão nova.',
      'Atualizações assinadas (atualizador oficial do Tauri): a partir desta versão, cada Release traz o latest.json e as assinaturas, e o aplicativo só instala o que for assinado com a chave do autor. No Linux sem AppImage (.deb e .rpm) o aviso leva à página de download.',
    ],
  },
  {
    version: 'v1.12.0',
    date: '2026-12-22',
    title: 'Atualização pelo aplicativo, menu do site e BrUMaRe instalado',
    scope: ['app'],
    items: [
      'Atualização pelo próprio aplicativo (desktop): ao abrir, o CapivaTeX consulta o último Release no GitHub (uma requisição, sem enviar dados seus) e, se houver versão nova, avisa com os botões "Baixar e instalar" e "Agora não". O instalador só é baixado de github.com/brunohdmacedo/capivatex, é conferido com o SHA-256 publicado no Release e depois aberto (Windows: instalação passiva que reabre o app; macOS: abre o .dmg; Linux: troca o AppImage). No Linux sem AppImage o aviso leva à página de download. A web continua se atualizando sozinha, com o aviso "Recarregar".',
      'Menu "Site" na tela inicial e na barra do editor, igual ao menu do site do autor: Início, Sobre, Pesquisa, BrUMaRe, Tutorial, EngFísica, Trajetória, Produção, GitHub e Contato. Os links abrem no navegador.',
      'O item BrUMaRe do menu abre o BrUMaRe instalado (Windows, macOS ou Linux); se não estiver instalado, abre o site do BrUMaRe.',
      'Corrigido: no aplicativo de computador, links para brunohdmacedo.tech e para os repositórios do autor não abriam por falta de permissão do sistema.',
    ],
  },
  {
    version: 'v1.11.0',
    date: '2026-12-20',
    title: 'Recomendações para corrigir erros e avisos',
    scope: ['app'],
    items: [
      'O painel de log agora explica cada erro ou aviso conhecido em português e diz como corrigir, com um trecho de código para copiar: idioma do babel (brazilian), citação ou referência indefinida, caractere Unicode invisível (como U+202F), fórmula em título (\\texorpdfstring), figuras .eps, comando indefinido, arquivo não encontrado, $ faltando e linhas largas.',
      'Botão "Corrigir" em cada recomendação: instala o babel-portuges, troca brazil por brazilian, troca o caractere invisível por espaço, envolve fórmulas de títulos com \\texorpdfstring, cria a entrada que falta no .bib, acrescenta pacotes ao preâmbulo e compila de novo. A correção é salva e o projeto é compilado em seguida.',
    ],
  },
  {
    version: 'v1.10.2',
    date: '2026-12-20',
    title: 'Uma só logo em todo o aplicativo',
    scope: ['app'],
    items: [
      'A logo atual do CapivaTeX (a capivara) agora está em todo lugar: o ícone-fonte do aplicativo (apps/desktop/assets/icon.svg) deixou de ser o antigo "T" verde, e os ícones do Android (pasta gen) deixaram de ser o logo padrão do Tauri.',
    ],
  },
  {
    version: 'v1.10.1',
    date: '2026-12-20',
    title: 'Figuras com legenda, rótulo e fonte; \\brumare usa os ajustes do BrUMaRe',
    scope: ['app'],
    items: [
      'Toda imagem colocada no texto (arrastada da árvore ou do computador, ou escolhida no código) vira um ambiente figure completo: \\includegraphics com largura 0,9 da linha, \\caption{Título}, \\label{fig:nome} e uma linha de fonte, pronto para editar. Vale também para figuras de figuras/brumare/.',
      'O BrUMaRe agora pede título, fonte e largura ao enviar a figura e manda junto um arquivo .tex (figuras/brumare/nome.tex) com o ambiente figure pronto; \\brumare{nome} usa esse arquivo e, sem ele, só a imagem. Ao aceitar \\brumare no autocompletar, uma definição antiga do comando é atualizada. O aplicativo só aceita o .tex se for apenas um ambiente figure (até 20 mil caracteres).',
    ],
  },
  {
    version: 'v1.10.0',
    date: '2026-12-19',
    title: 'Ponte automática com o BrUMaRe no aplicativo',
    scope: ['app'],
    items: [
      'O aplicativo instalado recebe figuras do BrUMaRe sozinho: o botão "Enviar ao CapivaTeX" (BrUMaRe 3.5.1, instalado ou no navegador) grava a figura em figuras/brumare/ do projeto, e \\brumare{nome} no texto passa a mostrá-la, sem baixar nem arrastar.',
      'Segurança: um servidor local só em 127.0.0.1 (portas 47831 a 47835), que só responde ao BrUMaRe, só grava imagem ou PDF com nome simples em figuras/brumare/ dos projetos abertos e limita o arquivo a 40 MB.',
      'Se o CapivaTeX não estiver aberto, o BrUMaRe continua baixando o PNG como antes.',
    ],
  },
  {
    version: 'v1.9.0',
    date: '2026-12-19',
    title: 'Integração com o BrUMaRe: \\brumare{figura}',
    scope: ['app', 'site'],
    items: [
      'Escreva \\brumare{fig-dos} no texto: a figura que você exportar no BrUMaRe com esse nome (botão "Enviar ao CapivaTeX") entra no lugar da citação. Ela é gravada em figuras/brumare/ e aparece na hora, com o projeto aberto ou não.',
      'O comando \\brumare[opções]{nome} é definido no preâmbulo (usa \\includegraphics, largura padrão de 0,9 da linha); ao escolher \\brumare nas sugestões, a definição entra sozinha se faltar.',
      'Sugestões em \\brumare{: os nomes já citados no texto ("aguardando o BrUMaRe") e as figuras já enviadas.',
      'Arrastar do computador uma imagem com o nome de uma citação \\brumare{…} guarda o arquivo em figuras/brumare e usa a citação existente.',
      'A ponte funciona na versão web (CapivaTeX e BrUMaRe no mesmo site, brunohdmacedo.tech); no aplicativo de desktop, baixe o PNG no BrUMaRe e arraste para o editor.',
    ],
  },
  {
    version: 'v1.8.0',
    date: '2026-12-19',
    title: 'Galeria de figuras, arrastar para o código e sugestões que funcionam',
    scope: ['app', 'site'],
    items: [
      'Galeria de figuras na coluna da esquerda (aba Figuras): 69 figuras prontas de Física, Matemática, Química, Geral e 3D, com busca por nome (sem acento) e filtro por categoria. Todas foram compiladas com o Tectonic.',
      'Figuras 3D: cubo, paralelepípedo, eixos, vetor em coordenadas esféricas, esfera, cilindro, cone, plano e normal, rede cúbica, célula CFC, zona de Brillouin, esfera de Bloch e superfícies pgfplots (z = sen x·cos y, paraboloide, hélice, toro, campo vetorial).',
      'Clique numa figura para inserir no cursor ou arraste-a até o ponto desejado do código; os pacotes que faltam entram no preâmbulo.',
      'Arrastar arquivos da árvore para o editor gera \\includegraphics (imagens) ou \\input (.tex).',
      'Arrastar do computador para o editor: imagens vão para a pasta figuras/ e entram como ambiente figure com legenda e rótulo; arquivos .tex entram no projeto (trechos viram \\input); .bib são guardados no projeto.',
      'Sugestões ao digitar: as de projeto (\\cite, \\ref, \\eqref, \\includegraphics, \\input) não apareciam no app porque o módulo de LaTeX substituía as fontes; agora funcionam, junto com as do LaTeX.',
      'Novas sugestões: prefixos em \\label{ (fig:, eq:, tab:…), endereços em \\href e \\url (campos url/doi do .bib e links já usados), ambientes em \\begin{ e \\end{ (o ambiente aberto vem primeiro, e os seus \\newenvironment entram), \\eqref prioriza equações e comandos de texto (\\textbf, \\caption, \\footnote…).',
      'Lixeira de projetos: apague um projeto pelo ícone de lixeira no cartão da tela inicial ou pelo botão no topo do projeto aberto. Ele fica na Lixeira (tela inicial) por até 30 dias, com os dias restantes, e dá para restaurar ou apagar de vez; passados os 30 dias é apagado sozinho. No desktop vai para Documentos/CapivaTeX/.lixeira; no navegador fica no armazenamento local.',
    ],
  },
  {
    version: 'v1.7.0',
    date: '2026-12-18',
    title: 'Figuras TikZ e aba de Tutoriais',
    scope: ['app', 'site'],
    items: [
      'Figuras TikZ: botão novo na barra do projeto abre um quadro de desenho com o código TikZ ao vivo ao lado; clique numa forma e a linha do código acende, edite o código e o desenho muda junto.',
      'Desenho guiado: ponto, segmento, seta, círculo, arco, ângulo, curva, polígono e texto com rótulos em LaTeX, malha com encaixe, alças para arrastar, desfazer/refazer e zoom.',
      'Gráficos de funções escritos como no papel (2x+1, sen(x), e^x): y = f(x), paramétricas e polares, área sob a curva e entre duas curvas, campos vetoriais e eixos com malha; funções que explodem (tan, 1/x) são cortadas nos polos.',
      'Quase 30 peças prontas feitas só com TikZ básico: mecânica (bloco, plano inclinado, mola, roldana, pêndulo), circuitos (resistor, capacitor, pilha, chave, lâmpada) e diagramas de Feynman (férmion, fóton, glúon).',
      'Cole um TikZ existente no código e continue editando desenhando; o que o app não entende fica guardado intacto.',
      'Inserir no documento: a figura entra no cursor (nunca antes do \\begin{document}) e os pacotes que faltam entram no preâmbulo; também dá para salvar na biblioteca do projeto (pasta figuras/).',
      'Aba Tutoriais: guia de LaTeX com 9 lições e exemplos para copiar ou inserir no documento, e um carrossel com os vídeos do canal youtube.com/@brunohdmacedo (abre no navegador). Disponível na tela inicial e no botão do livro dentro do projeto.',
    ],
  },
  {
    version: 'v1.6.0',
    date: '2026-12-16',
    title: 'Sugestões estilo Overleaf, motores LaTeX e sincronização com o Overleaf',
    scope: ['app', 'site'],
    items: [
      'App: sugestões ao digitar, como no Overleaf — chaves do .bib em \\cite, rótulos em \\ref e \\eqref, imagens em \\includegraphics, arquivos em \\input e \\include, pacotes em \\usepackage.',
      'App: comandos de matemática (\\frac, \\sum, \\int, matrizes, letras gregas) só aparecem dentro de fórmulas; blocos prontos de figura, tabela, equação, lista, teorema e seções.',
      'App: seus próprios \\newcommand também entram nas sugestões; o índice do projeto se atualiza sozinho.',
      'App (desktop): pdfLaTeX e XeLaTeX funcionam mesmo sem TeX instalado, usando o Tectonic embarcado.',
      'App (desktop): botão "Instalar LuaLaTeX" baixa o TinyTeX do GitHub (com conferência de SHA-256) e ativa pdfLaTeX, XeLaTeX e LuaLaTeX nativos.',
      'App: projetos do Overleaf (integração Git, plano pago) sincronizam sozinhos a cada 20 segundos, com indicador na barra do editor.',
      'macOS: sem certificado da Apple, o app é assinado em modo ad-hoc; se o Mac disser que ele "está danificado", rode xattr -cr /Applications/CapivaTeX.app (o site e as notas do release explicam).',
      'Releases: fluxo "Release (instaladores)" com versão automática, notas geradas desta página e correções no CI.',
      'Site: as atualizações agora abrem e fecham (a mais recente vem aberta) e há botões para expandir ou recolher tudo.',
    ],
  },
  {
    version: 'v1.5',
    date: '2026-12-15',
    title: 'Downloads dos aplicativos',
    scope: ['app', 'site'],
    items: [
      'Site: nova seção "Baixar" com os instaladores de Windows (.exe e .msi), macOS (Apple Silicon e Intel) e Linux (AppImage e .deb), ligada aos releases do GitHub.',
      'Site: destaca o sistema do visitante e mostra a versão e o tamanho de cada arquivo quando há release publicado.',
      'App: link "Baixar" no rodapé da página inicial e na janela "Sobre e novidades".',
    ],
  },
  {
    version: 'v1.4',
    date: '2026-12-15',
    title: 'IA opcional, Home nova, site responsivo e esta página',
    scope: ['app', 'site'],
    items: [
      'App: leitura de manuscrito por IA na nuvem (opcional, desligada por padrão; usa a sua chave da API, guardada só na memória).',
      'App: a página inicial ganhou o fundo animado do site, com chuva de LaTeX e símbolos de física.',
      'App: rodapé com os créditos, janela "Sobre e novidades" e foto do autor.',
      'Site: layout responsivo para celular, tablet e telas grandes.',
      'Site: nova seção "LaTeX básico" (estrutura, capítulos, tabelas, figuras, quadros e equações).',
      'Site: seção "Sobre o autor" com contatos e redes, e rodapé com os créditos.',
      'Site e app: esta página dinâmica de novidades, alimentada por um único arquivo (changelog.json).',
      'Linux: AppImage e .deb entram no fluxo de release (ainda não testado em uma máquina Linux).',
    ],
  },
  {
    version: 'v1.3',
    date: '2026-12-15',
    title: 'Foto → LaTeX',
    scope: ['app', 'site'],
    items: [
      'OCR local de fotos e PDFs escaneados, com rascunho LaTeX para revisar.',
      'Aviso claro sobre os limites com manuscrito e fórmulas à mão.',
    ],
  },
  {
    version: 'v1.2',
    date: '2026-12-15',
    title: 'Importar do Word',
    scope: ['app', 'site'],
    items: [
      'Converte um documento .docx em projeto LaTeX (títulos, listas, tabelas, figuras e equações).',
      'Limites da conversão descritos no tutorial.',
    ],
  },
  {
    version: 'v1.1',
    date: '2026-12-15',
    title: 'Nova identidade visual do site',
    scope: ['site'],
    items: [
      'Tema escuro "laboratório" com fundo animado de código LaTeX e símbolos da física.',
      'Demonstração ao vivo no topo e galeria de equações clássicas (clique para copiar).',
      'Números do projeto e animações de entrada (desligadas para quem prefere menos movimento).',
    ],
  },
  {
    version: 'v1.0',
    date: '2026-12-15',
    title: 'Primeira versão',
    scope: ['app', 'site'],
    items: [
      'Editor LaTeX offline-first para Windows, macOS e navegador, com PDF ao lado e SyncTeX.',
      'Modelos, Git, colaboração, histórico, revisão, contas e cofre criptografado.',
      'Página de apresentação com tutoriais, atalhos, limites conhecidos e perguntas frequentes.',
    ],
  },
];
