/** Listas de repositórios remotos: GitHub (API, inclui privados) e projetos do Overleaf (guardados). */

export interface GithubRepo {
  fullName: string;
  name: string;
  description: string;
  private: boolean;
  /** HTTPS sempre, no próprio github.com. */
  cloneUrl: string;
  updatedAt: string;
}

export interface OverleafProject {
  id: string;
  name: string;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

const MAX_PAGES = 5;
const PER_PAGE = 100;
const GITHUB_CLONE = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\.git$/;

/** Aceita só o que a API devolve em formato esperado; o resto é descartado (a resposta vem de fora). */
export function sanitizeGithubRepos(data: unknown): GithubRepo[] {
  if (!Array.isArray(data)) return [];
  const out: GithubRepo[] = [];
  for (const item of data) {
    const r = item as Record<string, unknown> | null;
    if (!r || typeof r.full_name !== 'string' || typeof r.clone_url !== 'string') continue;
    if (!GITHUB_CLONE.test(r.clone_url)) continue;
    out.push({
      fullName: r.full_name.slice(0, 140),
      name: typeof r.name === 'string' ? r.name.slice(0, 100) : r.full_name,
      description: typeof r.description === 'string' ? r.description.slice(0, 300) : '',
      private: r.private === true,
      cloneUrl: r.clone_url,
      updatedAt: typeof r.updated_at === 'string' ? r.updated_at : '',
    });
  }
  return out;
}

/**
 * Repositórios aos quais o token dá acesso (próprios, de colaboração e de organizações). Os
 * privados só aparecem se o token tiver permissão para eles (escopo `repo` no OAuth, ou um token
 * fino com acesso ao repositório).
 */
export async function listGithubRepos(
  token: string,
  fetchFn: FetchFn,
  apiBase = 'https://api.github.com',
): Promise<GithubRepo[]> {
  const repos: GithubRepo[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url =
      `${apiBase}/user/repos?per_page=${PER_PAGE}&page=${page}&sort=updated` +
      '&affiliation=owner,collaborator,organization_member';
    const res = await fetchFn(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
    if (res.status === 401) throw new Error('O GitHub recusou o token. Reconecte a conta.');
    if (res.status === 403)
      throw new Error('O GitHub negou o acesso (limite de uso ou permissão do token).');
    if (!res.ok) throw new Error(`Erro do GitHub: HTTP ${res.status}.`);
    const batch = sanitizeGithubRepos(await res.json());
    repos.push(...batch);
    if ((await Promise.resolve(res.headers.get('link')))?.includes('rel="next"') !== true) break;
  }
  return repos;
}

const OVERLEAF_ID = /^[0-9a-f]{24}$/i;

/** Aceita o endereço do projeto (overleaf.com/project/<id>), o do Git ou só o código de 24 caracteres. */
export function parseOverleafProject(input: string): string | null {
  const text = input.trim();
  if (OVERLEAF_ID.test(text)) return text.toLowerCase();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host !== 'git.overleaf.com' && host !== 'overleaf.com' && !host.endsWith('.overleaf.com'))
    return null;
  const id =
    url.pathname
      .split('/')
      .filter(Boolean)
      .pop()
      ?.replace(/\.git$/, '') ?? '';
  return OVERLEAF_ID.test(id) ? id.toLowerCase() : null;
}

export function overleafGitUrl(id: string): string {
  if (!OVERLEAF_ID.test(id)) throw new Error('Código de projeto do Overleaf inválido.');
  return `https://git.overleaf.com/${id.toLowerCase()}`;
}

/** Lista guardada no aparelho: só aceita itens com código válido e nome de tamanho razoável. */
export function sanitizeOverleafList(data: unknown): OverleafProject[] {
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const out: OverleafProject[] = [];
  for (const item of data) {
    const o = item as { id?: unknown; name?: unknown } | null;
    if (!o || typeof o.id !== 'string' || !OVERLEAF_ID.test(o.id)) continue;
    const id = o.id.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, 80) : '';
    out.push({ id, name: name || id });
  }
  return out.slice(0, 200);
}

/** Nome de projeto aceito pelo app (letras, números, espaço, _ . -), sem repetir os existentes. */
export function uniqueProjectName(wanted: string, existing: string[]): string {
  const base =
    wanted
      .replace(/[^\p{L}\p{N} _.-]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s.]+/, '')
      .trim()
      .slice(0, 70) || 'Projeto remoto';
  const taken = new Set(existing.map((n) => n.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base} (${i})`.replace(/[()]/g, '');
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}
