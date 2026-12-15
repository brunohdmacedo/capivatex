const PREFIX = 'capivatex1.';
export const MAX_SIGNALING = 3;

export interface Invite {
  /** Nome da sala (aleatório, não adivinhável). */
  room: string;
  /** Senha da sala: criptografa a sinalização; só quem tem o convite entra. */
  key: string;
  /** Servidores de sinalização (WebSocket) que ajudam os dois lados a se encontrar. */
  signaling: string[];
}

const randomToken = (bytes: number): string => {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...data))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
};

/** wss:// sempre; ws:// só para a própria máquina (testes). */
export function isAllowedSignaling(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.username || url.password || url.hash) return false;
    if (url.protocol === 'wss:') return true;
    return url.protocol === 'ws:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

/** Lista digitada pelo usuário (vírgula, espaço ou linha); ignora o que não é válido. */
export function parseSignaling(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter(isAllowedSignaling))].slice(0, MAX_SIGNALING);
}

export function createInvite(signaling: string[]): Invite {
  const servers = signaling.filter(isAllowedSignaling).slice(0, MAX_SIGNALING);
  if (servers.length === 0)
    throw new Error('Informe um servidor de sinalização (wss://…) para convidar alguém.');
  return { room: randomToken(16), key: randomToken(16), signaling: servers };
}

export function encodeInvite(invite: Invite): string {
  const json = JSON.stringify({ v: 1, r: invite.room, k: invite.key, s: invite.signaling });
  const bytes = new TextEncoder().encode(json);
  return (
    PREFIX +
    btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
  );
}

const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

/** Lê um convite colado pelo usuário; o conteúdo vem de fora e é validado campo a campo. */
export function decodeInvite(code: string): Invite {
  const bad = () => new Error('Convite inválido.');
  const trimmed = code.trim();
  if (!trimmed.startsWith(PREFIX) || trimmed.length > 2000) throw bad();
  let parsed: unknown;
  try {
    const b64 = trimmed.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/');
    parsed = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))),
    );
  } catch {
    throw bad();
  }
  const o = parsed as { v?: unknown; r?: unknown; k?: unknown; s?: unknown } | null;
  if (!o || o.v !== 1 || typeof o.r !== 'string' || typeof o.k !== 'string' || !Array.isArray(o.s))
    throw bad();
  if (!TOKEN.test(o.r) || !TOKEN.test(o.k)) throw bad();
  const signaling = o.s
    .filter((u): u is string => typeof u === 'string' && isAllowedSignaling(u))
    .slice(0, MAX_SIGNALING);
  if (signaling.length === 0) throw bad();
  return { room: o.r, key: o.k, signaling };
}
