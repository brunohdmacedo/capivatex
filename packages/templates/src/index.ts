/** Modelos de projeto. Os arquivos ficam em `files/<id>/` e são embutidos no build. */
export type TemplateId =
  | 'article'
  | 'abnt'
  | 'ieee'
  | 'ams'
  | 'acs'
  | 'elsevier'
  | 'acm'
  | 'thesis'
  | 'report'
  | 'beamer'
  | 'poster'
  | 'cv'
  | 'letter'
  | 'exam';

export type TemplateCategory =
  'journal' | 'university' | 'presentation' | 'professional' | 'general';

/** Ordem em que as categorias aparecem na página inicial. */
export const CATEGORIES: Array<{ id: TemplateCategory; label: { 'pt-BR': string; en: string } }> = [
  { id: 'journal', label: { 'pt-BR': 'Revistas e periódicos', en: 'Journals' } },
  {
    id: 'university',
    label: { 'pt-BR': 'Universidade e trabalhos acadêmicos', en: 'University & theses' },
  },
  {
    id: 'presentation',
    label: { 'pt-BR': 'Apresentações e pôsteres', en: 'Presentations & posters' },
  },
  { id: 'professional', label: { 'pt-BR': 'Currículo e cartas', en: 'CV & letters' } },
  { id: 'general', label: { 'pt-BR': 'Outros', en: 'Other' } },
];

export interface TemplateFile {
  path: string;
  content: string;
}

export interface TemplateInfo {
  id: TemplateId;
  category: TemplateCategory;
  /** Palavras que levam a este modelo na busca (siglas, instituições, tipo de documento). */
  keywords: string[];
  name: { 'pt-BR': string; en: string };
  description: { 'pt-BR': string; en: string };
  files: TemplateFile[];
}

const META: Array<Omit<TemplateInfo, 'files'>> = [
  {
    id: 'article',
    category: 'general',
    keywords: ['artigo', 'article', 'paper', 'generico', 'geral', 'natbib', 'tikz'],
    name: { 'pt-BR': 'Artigo', en: 'Article' },
    description: {
      'pt-BR': 'Artigo com equações, tabela, TikZ e bibliografia (natbib).',
      en: 'Article with equations, table, TikZ and bibliography (natbib).',
    },
  },
  {
    id: 'abnt',
    category: 'university',
    keywords: [
      'abnt',
      'abntex2',
      'tcc',
      'dissertacao',
      'monografia',
      'brasil',
      'nbr',
      'norma',
      'universidade',
      'usp',
      'unicamp',
      'ufrj',
      'ufmg',
      'ufrgs',
      'unila',
    ],
    name: { 'pt-BR': 'Trabalho acadêmico ABNT', en: 'ABNT thesis (Brazil)' },
    description: {
      'pt-BR': 'Dissertação/TCC nas normas ABNT com abnTeX2 e citações autor-data.',
      en: 'Brazilian ABNT-compliant thesis using abnTeX2.',
    },
  },
  {
    id: 'ieee',
    category: 'journal',
    keywords: [
      'ieee',
      'ieeetran',
      'conferencia',
      'conference',
      'revista',
      'journal',
      'duas',
      'colunas',
    ],
    name: { 'pt-BR': 'Artigo IEEE', en: 'IEEE paper' },
    description: {
      'pt-BR': 'Artigo de conferência em duas colunas (IEEEtran).',
      en: 'Two-column conference paper (IEEEtran).',
    },
  },
  {
    id: 'thesis',
    category: 'university',
    keywords: ['tese', 'doutorado', 'mestrado', 'thesis', 'dissertation', 'phd', 'capitulos'],
    name: { 'pt-BR': 'Tese', en: 'Thesis' },
    description: {
      'pt-BR': 'Tese com capa, sumário, listas e capítulos em arquivos separados.',
      en: 'Thesis with title page, contents, lists and one file per chapter.',
    },
  },
  {
    id: 'beamer',
    category: 'presentation',
    keywords: ['beamer', 'slides', 'apresentacao', 'presentation', 'seminario', 'defesa'],
    name: { 'pt-BR': 'Apresentação (Beamer)', en: 'Presentation (Beamer)' },
    description: {
      'pt-BR': 'Slides 16:9 com tema Madrid, colunas e animações.',
      en: '16:9 slides with the Madrid theme, columns and overlays.',
    },
  },
  {
    id: 'cv',
    category: 'professional',
    keywords: ['curriculo', 'curriculum', 'cv', 'resume', 'moderncv', 'emprego'],
    name: { 'pt-BR': 'Currículo', en: 'CV / Résumé' },
    description: {
      'pt-BR': 'Currículo com moderncv (estilo clássico).',
      en: 'Résumé with moderncv (classic style).',
    },
  },
  {
    id: 'letter',
    category: 'professional',
    keywords: ['carta', 'letter', 'oficio', 'formal', 'koma', 'scrlttr2'],
    name: { 'pt-BR': 'Carta', en: 'Letter' },
    description: {
      'pt-BR': 'Carta formal com KOMA-Script (scrlttr2).',
      en: 'Formal letter with KOMA-Script (scrlttr2).',
    },
  },
  {
    id: 'ams',
    category: 'journal',
    keywords: [
      'ams',
      'amsart',
      'matematica',
      'mathematics',
      'teorema',
      'theorem',
      'american mathematical society',
      'revista',
    ],
    name: { 'pt-BR': 'Artigo de matemática (AMS)', en: 'Mathematics article (AMS)' },
    description: {
      'pt-BR': 'Classe amsart da American Mathematical Society, com teoremas, lemas e provas.',
      en: 'American Mathematical Society amsart class, with theorems, lemmas and proofs.',
    },
  },
  {
    id: 'acs',
    category: 'journal',
    keywords: [
      'acs',
      'achemso',
      'quimica',
      'chemistry',
      'jacs',
      'american chemical society',
      'mhchem',
      'revista',
    ],
    name: { 'pt-BR': 'Artigo de química (ACS)', en: 'Chemistry article (ACS)' },
    description: {
      'pt-BR': 'Periódicos da American Chemical Society (achemso) com fórmulas químicas (mhchem).',
      en: 'American Chemical Society journals (achemso) with chemical formulas (mhchem).',
    },
  },
  {
    id: 'elsevier',
    category: 'journal',
    keywords: ['elsevier', 'elsarticle', 'sciencedirect', 'revista', 'journal', 'periodico'],
    name: { 'pt-BR': 'Artigo Elsevier (desktop)', en: 'Elsevier article (desktop)' },
    description: {
      'pt-BR':
        'Classe elsarticle. Compila só no aplicativo desktop: a versão web não traz esta classe.',
      en: 'elsarticle class. Compiles only in the desktop app: the web version lacks this class.',
    },
  },
  {
    id: 'acm',
    category: 'journal',
    keywords: [
      'acm',
      'acmart',
      'computacao',
      'computing',
      'sigconf',
      'conferencia',
      'conference',
      'revista',
    ],
    name: { 'pt-BR': 'Artigo ACM (desktop)', en: 'ACM article (desktop)' },
    description: {
      'pt-BR':
        'Classe acmart (sigconf). Compila só no aplicativo desktop: a versão web não traz esta classe.',
      en: 'acmart class (sigconf). Compiles only in the desktop app: the web version lacks this class.',
    },
  },
  {
    id: 'report',
    category: 'university',
    keywords: ['relatorio', 'report', 'tecnico', 'laboratorio', 'estagio', 'trabalho'],
    name: { 'pt-BR': 'Relatório técnico', en: 'Technical report' },
    description: {
      'pt-BR': 'Relatório com capítulos, sumário, equações e tabela.',
      en: 'Report with chapters, contents, equations and a table.',
    },
  },
  {
    id: 'poster',
    category: 'presentation',
    keywords: ['poster', 'poster', 'painel', 'congresso', 'evento', 'tikzposter', 'a0'],
    name: { 'pt-BR': 'Pôster científico (A0)', en: 'Scientific poster (A0)' },
    description: {
      'pt-BR': 'Pôster A0 em colunas com blocos (tikzposter).',
      en: 'A0 poster with columns and blocks (tikzposter).',
    },
  },
  {
    id: 'exam',
    category: 'general',
    keywords: [
      'prova',
      'exame',
      'exam',
      'avaliacao',
      'questoes',
      'gabarito',
      'professor',
      'escola',
    ],
    name: { 'pt-BR': 'Prova com gabarito', en: 'Exam with answer key' },
    description: {
      'pt-BR': 'Prova com questões pontuadas, alternativas e gabarito opcional (exam).',
      en: 'Exam with scored questions, choices and an optional answer key (exam).',
    },
  },
];

const RAW = import.meta.glob<string>('../files/**/*', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Agrupa os arquivos embutidos por modelo: "../files/<id>/<caminho>". */
export function filesFor(id: TemplateId, raw: Record<string, string> = RAW): TemplateFile[] {
  const prefix = `../files/${id}/`;
  return Object.entries(raw)
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, content]) => ({ path: key.slice(prefix.length), content }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export const TEMPLATES: TemplateInfo[] = META.map((m) => ({ ...m, files: filesFor(m.id) }));

export function getTemplate(id: TemplateId): TemplateInfo {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) throw new Error(`Modelo desconhecido: ${id}`);
  return t;
}

/** Minúsculas, sem acentos e sem pontuação: "Pôster A0!" → "poster a0". */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Todas as palavras da busca precisam aparecer (no nome, descrição, categoria, id ou palavras-chave). */
export function searchTemplates(
  query: string,
  locale: 'pt-BR' | 'en',
  list: TemplateInfo[] = TEMPLATES,
): TemplateInfo[] {
  const words = normalizeText(query).split(' ').filter(Boolean);
  if (words.length === 0) return list;
  return list.filter((t) => {
    const category = CATEGORIES.find((c) => c.id === t.category)?.label ?? { 'pt-BR': '', en: '' };
    const haystack = normalizeText(
      [
        t.id,
        t.name['pt-BR'],
        t.name.en,
        t.description[locale],
        category['pt-BR'],
        category.en,
        ...t.keywords,
      ].join(' '),
    );
    return words.every((w) => haystack.includes(w));
  });
}
