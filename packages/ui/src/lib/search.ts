import { normalizeText } from 'capivatex-templates';

/** Projetos cujo nome contém todas as palavras da busca (sem acentos nem maiúsculas). */
export function searchProjects<T extends { name: string }>(query: string, projects: T[]): T[] {
  const words = normalizeText(query).split(' ').filter(Boolean);
  if (words.length === 0) return projects;
  return projects.filter((p) => {
    const name = normalizeText(p.name);
    return words.every((w) => name.includes(w));
  });
}
