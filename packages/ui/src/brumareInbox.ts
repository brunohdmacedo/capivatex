// Ponte com o BrUMaRe (mesmo site, brunohdmacedo.tech): uma "caixa de entrada" no IndexedDB.
//
// Banco `capivatex-inbox` (versão 1):
//   - `items`    (chave automática): { projeto?: string, nome: string, dados: Uint8Array, mime: string, criadoMs: number }
//                gravado pelo BrUMaRe; o CapivaTeX importa a imagem para `brumare/figure/<nome>` e o .tex para `brumare/tex/<nome>` e apaga o item.
//   - `projetos` (chave "lista"):    { projetos: { nome: string; citados: string[] }[], atualizadoMs: number }
//                gravado pelo CapivaTeX para o BrUMaRe oferecer os projetos e os nomes já citados com \brumare{…}.
// O aviso de novidade vai por BroadcastChannel("capivatex-inbox"). Item sem projeto vai para o projeto aberto.
import {
  brumareFolderFor,
  isBrumareFigureTex,
  isBrumareId,
  joinPath,
  type Platform,
  type ProjectSummary,
} from 'capivatex-core';

const DB = 'capivatex-inbox';
export const INBOX_CHANNEL = 'capivatex-inbox';

export interface InboxItem {
  id?: number;
  projeto?: string;
  nome: string;
  dados: Uint8Array;
  mime: string;
  criadoMs: number;
}

const req = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('Falha no IndexedDB'));
  });

function openInbox(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('items', { keyPath: 'id', autoIncrement: true });
      open.result.createObjectStore('projetos');
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error('IndexedDB indisponível'));
  });
}

/** Nome de arquivo aceito: sem pastas, só imagem/PDF e o .tex da figura. */
export const isInboxName = (nome: string): boolean =>
  !/[\\/]/.test(nome) &&
  /\.(png|jpe?g|pdf|tex)$/i.test(nome) &&
  isBrumareId(nome.replace(/\.(png|jpe?g|pdf|tex)$/i, ''));

export async function publishProjects(
  projects: ProjectSummary[],
  open: { name: string; cited: string[] } | null,
): Promise<void> {
  const db = await openInbox();
  const lista = projects.map((p) => ({
    nome: p.name,
    citados: open && open.name === p.name ? open.cited : [],
  }));
  await req(
    db
      .transaction('projetos', 'readwrite')
      .objectStore('projetos')
      .put({ projetos: lista, atualizadoMs: Date.now() }, 'lista'),
  );
  db.close();
}

/**
 * Importa o que o BrUMaRe enviou. Devolve os nomes gravados (`projeto: nome`).
 * Itens de um projeto que não existe aqui, ou sem projeto quando nada está aberto, ficam na caixa.
 */
export async function drainInbox(
  platform: Platform,
  projects: ProjectSummary[],
  openRoot: string | null,
): Promise<{ saved: string[]; roots: Set<string> }> {
  const db = await openInbox();
  const saved: string[] = [];
  const roots = new Set<string>();
  try {
    const items = (await req(
      db.transaction('items', 'readonly').objectStore('items').getAll(),
    )) as InboxItem[];
    // Mesmo nome enviado mais de uma vez: vale o mais novo (os anteriores são descartados).
    items.sort((a, b) => a.criadoMs - b.criadoMs || (a.id ?? 0) - (b.id ?? 0));
    const newest = new Map<string, InboxItem>();
    for (const item of items) newest.set(`${item.projeto ?? ''}\u0000${item.nome}`, item);
    for (const item of items) {
      if (newest.get(`${item.projeto ?? ''}\u0000${item.nome}`) !== item) {
        await req(db.transaction('items', 'readwrite').objectStore('items').delete(item.id!));
        continue;
      }
      const texRuim =
        /\.tex$/i.test(item.nome) &&
        item.dados instanceof Uint8Array &&
        !isBrumareFigureTex(new TextDecoder().decode(item.dados));
      if (!isInboxName(item.nome) || !(item.dados instanceof Uint8Array) || texRuim) {
        await req(db.transaction('items', 'readwrite').objectStore('items').delete(item.id!));
        continue;
      }
      const byName = item.projeto ? projects.find((p) => p.name === item.projeto) : undefined;
      const target =
        byName ?? (!item.projeto ? projects.find((p) => p.root === openRoot) : undefined);
      if (!target) continue;
      await platform.fs.writeBinary(
        target.root,
        joinPath(brumareFolderFor(item.nome), item.nome),
        item.dados,
        true,
      );
      await req(db.transaction('items', 'readwrite').objectStore('items').delete(item.id!));
      saved.push(`${target.name}: ${item.nome}`);
      roots.add(target.root);
    }
  } finally {
    db.close();
  }
  return { saved, roots };
}
