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
