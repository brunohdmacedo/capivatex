/**
 * Cofre de credenciais: tudo o que é segredo (tokens do Drive, GitHub, OneDrive, Overleaf)
 * fica cifrado com AES-256-GCM, usando uma chave derivada da senha mestra (PBKDF2-SHA256).
 * A senha nunca é gravada; sem ela o conteúdo não pode ser lido. Usa só WebCrypto, então
 * funciona igual no navegador, no WebView do Tauri (desktop e Android) e no Node.
 */

/** Armazenamento mínimo (compatível com `localStorage`). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryKeyValue implements KeyValueStore {
  private readonly map = new Map<string, string>();
  getItem = (key: string): string | null => this.map.get(key) ?? null;
  setItem = (key: string, value: string): void => void this.map.set(key, value);
  removeItem = (key: string): void => void this.map.delete(key);
  entries = (): IterableIterator<[string, string]> => this.map.entries();
}

export interface VaultOptions {
  /** Iterações do PBKDF2 (padrão: 600 000, recomendação da OWASP para SHA-256). */
  iterations?: number;
  /** Chave de armazenamento. */
  storageKey?: string;
}

interface VaultDocument {
  v: 1;
  salt: string;
  iterations: number;
  /** base64(iv ‖ texto cifrado). */
  data: string;
}

const DEFAULT_ITERATIONS = 600_000;
const MIN_PASSWORD = 8;
const MIN_ITERATIONS = 1000;
const MAX_ITERATIONS = 5_000_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
export const VAULT_STORAGE_KEY = 'capivatex.vault.v1';

const toB64 = (bytes: Uint8Array): string => {
  let out = '';
  for (const b of bytes) out += String.fromCharCode(b);
  return btoa(out);
};
const fromB64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const random = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));

async function deriveKey(password: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export class Vault {
  private readonly kv: KeyValueStore;
  /** Iterações para cofres novos; um cofre existente mantém as do seu documento. */
  private readonly iterations: number;
  private activeIterations: number;
  private readonly storageKey: string;
  private key: CryptoKey | null = null;
  private salt: Uint8Array | null = null;
  private data: Record<string, unknown> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(kv: KeyValueStore, options: VaultOptions = {}) {
    this.kv = kv;
    this.iterations = options.iterations ?? DEFAULT_ITERATIONS;
    this.activeIterations = this.iterations;
    this.storageKey = options.storageKey ?? VAULT_STORAGE_KEY;
  }

  get unlocked(): boolean {
    return this.data !== null;
  }

  exists(): boolean {
    return this.kv.getItem(this.storageKey) !== null;
  }

  get<T = unknown>(name: string): T | undefined {
    return this.data?.[name] as T | undefined;
  }

  keys(): string[] {
    return this.data ? Object.keys(this.data) : [];
  }

  async create(password: string): Promise<void> {
    if (this.exists()) throw new Error('Já existe um cofre; desbloqueie-o ou apague-o antes.');
    if (password.length < MIN_PASSWORD) {
      throw new Error(`A senha mestra precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
    }
    this.salt = random(SALT_BYTES);
    this.activeIterations = this.iterations;
    this.key = await deriveKey(password, this.salt, this.iterations);
    this.data = {};
    await this.persist();
  }

  async unlock(password: string): Promise<void> {
    const raw = this.kv.getItem(this.storageKey);
    if (!raw) throw new Error('Nenhum cofre criado ainda.');
    const doc = JSON.parse(raw) as VaultDocument;
    // Um documento adulterado não pode travar a aba com um custo absurdo de derivação.
    if (doc.v !== 1 || !(doc.iterations >= MIN_ITERATIONS && doc.iterations <= MAX_ITERATIONS)) {
      throw new Error('Cofre corrompido ou de versão desconhecida.');
    }
    const salt = fromB64(doc.salt);
    const key = await deriveKey(password, salt, doc.iterations);
    const packed = fromB64(doc.data);
    try {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: packed.slice(0, IV_BYTES) as BufferSource },
        key,
        packed.slice(IV_BYTES) as BufferSource,
      );
      this.data = JSON.parse(new TextDecoder().decode(plain)) as Record<string, unknown>;
    } catch {
      throw new Error('Senha mestra incorreta ou cofre corrompido.');
    }
    this.salt = salt;
    this.key = key;
    this.activeIterations = doc.iterations;
  }

  lock(): void {
    this.key = null;
    this.salt = null;
    this.data = null;
  }

  /** Apaga o cofre e tudo o que ele guarda (esqueceu a senha). */
  reset(): void {
    this.lock();
    this.kv.removeItem(this.storageKey);
  }

  async set(name: string, value: unknown): Promise<void> {
    const data = this.requireData();
    this.data = { ...data, [name]: value };
    await this.persist();
  }

  async remove(name: string): Promise<void> {
    const { [name]: _gone, ...rest } = this.requireData();
    void _gone;
    this.data = rest;
    await this.persist();
  }

  async changePassword(current: string, next: string): Promise<void> {
    if (next.length < MIN_PASSWORD) {
      throw new Error(`A senha mestra precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
    }
    this.requireData();
    // Confere a senha atual antes de trocar.
    const check = new Vault(this.kv, { iterations: this.iterations, storageKey: this.storageKey });
    await check.unlock(current);
    const salt = random(SALT_BYTES);
    const key = await deriveKey(next, salt, this.iterations);
    // Troca salt/chave só depois de derivar: gravações feitas durante a derivação não se perdem.
    this.salt = salt;
    this.key = key;
    this.activeIterations = this.iterations;
    await this.persist();
  }

  private requireData(): Record<string, unknown> {
    if (!this.data) throw new Error('O cofre está bloqueado.');
    return this.data;
  }

  /** Gravações em série: duas chamadas seguidas não se sobrescrevem fora de ordem. */
  private persist(): Promise<void> {
    const run = this.queue.then(() => this.write());
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async write(): Promise<void> {
    if (!this.key || !this.salt || !this.data) throw new Error('O cofre está bloqueado.');
    const iv = random(IV_BYTES);
    const cipher = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        this.key,
        new TextEncoder().encode(JSON.stringify(this.data)),
      ),
    );
    const packed = new Uint8Array(iv.length + cipher.length);
    packed.set(iv);
    packed.set(cipher, iv.length);
    const doc: VaultDocument = {
      v: 1,
      salt: toB64(this.salt),
      iterations: this.activeIterations,
      data: toB64(packed),
    };
    this.kv.setItem(this.storageKey, JSON.stringify(doc));
  }
}
