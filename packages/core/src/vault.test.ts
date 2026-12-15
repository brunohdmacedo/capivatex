import { describe, expect, test } from 'vitest';
import { MemoryKeyValue, Vault } from './vault';

const fast = { iterations: 1000 };
const make = (kv = new MemoryKeyValue()) => ({ kv, vault: new Vault(kv, fast) });

describe('Vault', () => {
  test('starts empty and locked', () => {
    const { vault } = make();
    expect(vault.exists()).toBe(false);
    expect(vault.unlocked).toBe(false);
    expect(vault.get('drive')).toBeUndefined();
  });

  test('create unlocks and stores values that survive a lock/unlock cycle', async () => {
    const { vault } = make();
    await vault.create('correct horse');
    expect(vault.unlocked).toBe(true);
    await vault.set('github', { token: 'ghp_secret' });
    vault.lock();
    expect(vault.unlocked).toBe(false);
    expect(vault.get('github')).toBeUndefined();
    await vault.unlock('correct horse');
    expect(vault.get('github')).toEqual({ token: 'ghp_secret' });
  });

  test('never writes secrets or the password in plain text', async () => {
    const { vault, kv } = make();
    await vault.create('correct horse');
    await vault.set('overleaf', { token: 'olp_TOPSECRET' });
    const raw = [...kv.entries()].map(([, v]) => v).join('\n');
    expect(raw).not.toContain('olp_TOPSECRET');
    expect(raw).not.toContain('correct horse');
    expect(raw).not.toContain('overleaf');
  });

  test('rejects a wrong password and stays locked', async () => {
    const { vault } = make();
    await vault.create('right password');
    vault.lock();
    await expect(vault.unlock('wrong password')).rejects.toThrow(/senha/i);
    expect(vault.unlocked).toBe(false);
  });

  test('a second instance over the same storage can unlock', async () => {
    const { kv, vault } = make();
    await vault.create('pw-12345678');
    await vault.set('drive', { refresh: 'r1' });
    const other = new Vault(kv, fast);
    expect(other.exists()).toBe(true);
    await other.unlock('pw-12345678');
    expect(other.get('drive')).toEqual({ refresh: 'r1' });
  });

  test('uses a fresh salt and IV per vault and per save', async () => {
    const a = make();
    const b = make();
    await a.vault.create('same-password');
    await b.vault.create('same-password');
    expect(a.kv.getItem('capivatex.vault.v1')).not.toBe(b.kv.getItem('capivatex.vault.v1'));
    const first = a.kv.getItem('capivatex.vault.v1');
    await a.vault.set('x', 1);
    await a.vault.set('x', 1);
    expect(a.kv.getItem('capivatex.vault.v1')).not.toBe(first);
  });

  test('detects tampered ciphertext', async () => {
    const { kv, vault } = make();
    await vault.create('pw-12345678');
    await vault.set('drive', { a: 1 });
    vault.lock();
    const doc = JSON.parse(kv.getItem('capivatex.vault.v1')!) as { data: string };
    const bytes = Uint8Array.from(atob(doc.data), (c) => c.charCodeAt(0));
    bytes[bytes.length - 1] ^= 1;
    doc.data = btoa(String.fromCharCode(...bytes));
    kv.setItem('capivatex.vault.v1', JSON.stringify(doc));
    await expect(vault.unlock('pw-12345678')).rejects.toThrow();
  });

  test('refuses short passwords, writes while locked, and double create', async () => {
    const { vault } = make();
    await expect(vault.create('curta')).rejects.toThrow(/8/);
    await expect(vault.set('a', 1)).rejects.toThrow(/bloqueado/i);
    await vault.create('long-enough-pw');
    await expect(vault.create('long-enough-pw')).rejects.toThrow();
  });

  test('remove deletes one entry; reset forgets everything', async () => {
    const { vault, kv } = make();
    await vault.create('pw-12345678');
    await vault.set('a', 1);
    await vault.set('b', 2);
    await vault.remove('a');
    expect(vault.get('a')).toBeUndefined();
    expect(vault.get('b')).toBe(2);
    vault.reset();
    expect(vault.exists()).toBe(false);
    expect(kv.getItem('capivatex.vault.v1')).toBeNull();
  });

  test('keys lists the stored entries only while unlocked', async () => {
    const { vault } = make();
    await vault.create('pw-12345678');
    await vault.set('drive', {});
    await vault.set('github', {});
    expect(vault.keys().sort()).toEqual(['drive', 'github']);
    vault.lock();
    expect(vault.keys()).toEqual([]);
  });

  test('changePassword re-encrypts with the new password', async () => {
    const { vault } = make();
    await vault.create('old-password-1');
    await vault.set('drive', { a: 1 });
    await vault.changePassword('old-password-1', 'new-password-2');
    vault.lock();
    await expect(vault.unlock('old-password-1')).rejects.toThrow();
    await vault.unlock('new-password-2');
    expect(vault.get('drive')).toEqual({ a: 1 });
  });

  test('keeps the iteration count of an existing vault when saving', async () => {
    const kv = new MemoryKeyValue();
    const a = new Vault(kv, { iterations: 1000 });
    await a.create('pw-12345678');
    const b = new Vault(kv, { iterations: 2000 });
    await b.unlock('pw-12345678');
    await b.set('x', 1);
    b.lock();
    const c = new Vault(kv, { iterations: 1000 });
    await c.unlock('pw-12345678');
    expect(c.get('x')).toBe(1);
    expect(JSON.parse(kv.getItem('capivatex.vault.v1')!).iterations).toBe(1000);
  });

  test('rejects a tampered document with absurd iterations or version', async () => {
    const { kv, vault } = make();
    await vault.create('pw-12345678');
    vault.lock();
    const doc = JSON.parse(kv.getItem('capivatex.vault.v1')!);
    kv.setItem('capivatex.vault.v1', JSON.stringify({ ...doc, iterations: 2_000_000_000 }));
    await expect(vault.unlock('pw-12345678')).rejects.toThrow(/corrompido/);
    kv.setItem('capivatex.vault.v1', JSON.stringify({ ...doc, v: 2 }));
    await expect(vault.unlock('pw-12345678')).rejects.toThrow(/corrompido/);
  });

  test('a write queued while locking fails instead of pretending to save', async () => {
    const { vault } = make();
    await vault.create('pw-12345678');
    const pending = vault.set('a', 1);
    vault.lock();
    await expect(pending).rejects.toThrow(/bloqueado/);
  });
});
