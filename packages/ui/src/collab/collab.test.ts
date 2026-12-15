import { describe, expect, test } from 'vitest';
import * as Y from 'yjs';
import {
  createInvite,
  decodeInvite,
  encodeInvite,
  isAllowedSignaling,
  parseSignaling,
} from './invite';
import { CollabSession, isCollabPath, MAX_COLLAB_FILES } from './session';
import { applyTextDiff } from './textDiff';

/** Liga dois documentos como um provedor de rede faria, só que na memória. */
function link(a: Y.Doc, b: Y.Doc) {
  a.on(
    'update',
    (u: Uint8Array, origin: unknown) => origin !== 'net' && Y.applyUpdate(b, u, 'net'),
  );
  b.on(
    'update',
    (u: Uint8Array, origin: unknown) => origin !== 'net' && Y.applyUpdate(a, u, 'net'),
  );
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a), 'net');
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b), 'net');
}

describe('convite', () => {
  test('round-trips and rejects tampered or foreign codes', () => {
    const invite = createInvite([
      'wss://sinal.exemplo.org',
      'ws://localhost:4444',
      'http://ruim',
      'ws://evil.com',
    ]);
    expect(invite.signaling).toEqual(['wss://sinal.exemplo.org', 'ws://localhost:4444']);
    expect(decodeInvite(encodeInvite(invite))).toEqual(invite);
    for (const bad of [
      '',
      'xyz',
      'capivatex1.@@@',
      'capivatex1.' + btoa('{"v":2}'),
      'capivatex1.' + 'A'.repeat(5000),
    ])
      expect(() => decodeInvite(bad), bad.slice(0, 20)).toThrow(/inválido/);
    const evil = encodeInvite({
      room: 'a'.repeat(22),
      key: 'b'.repeat(22),
      signaling: ['javascript:alert(1)'],
    });
    expect(() => decodeInvite(evil)).toThrow(/inválido/);
    const shortKey = encodeInvite({ room: 'x', key: 'y', signaling: ['wss://a.b'] });
    expect(() => decodeInvite(shortKey)).toThrow(/inválido/);
  });

  test('requires a signaling server and generates unguessable, distinct rooms', () => {
    expect(() => createInvite([])).toThrow(/sinalização/);
    const a = createInvite(['wss://a.b']);
    const b = createInvite(['wss://a.b']);
    expect(a.room).not.toBe(b.room);
    expect(a.room).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  test('signaling parsing is strict: wss anywhere, ws only locally, max three', () => {
    expect(isAllowedSignaling('wss://x.org/path')).toBe(true);
    expect(isAllowedSignaling('ws://x.org')).toBe(false);
    expect(isAllowedSignaling('wss://u:p@x.org')).toBe(false);
    expect(parseSignaling('wss://a.org, wss://b.org\nwss://c.org wss://d.org lixo')).toHaveLength(
      3,
    );
  });
});

describe('applyTextDiff', () => {
  test('makes the minimal edit and keeps concurrent remote edits', () => {
    const doc = new Y.Doc();
    const t = doc.getText('t');
    t.insert(0, 'um dois três');
    expect(applyTextDiff(t, 'um DOIS três')).toBe(true);
    expect(t.toString()).toBe('um DOIS três');
    expect(applyTextDiff(t, 'um DOIS três')).toBe(false);
    applyTextDiff(t, '');
    expect(t.toString()).toBe('');
  });
});

describe('CollabSession', () => {
  const make = () => {
    const received: Array<[string, string]> = [];
    const s = new CollabSession({ onRemoteChange: (p, c) => received.push([p, c]) });
    return { s, received };
  };

  test('accepts only safe text paths', () => {
    for (const ok of ['main.tex', 'cap/intro.tex', 'refs.bib'])
      expect(isCollabPath(ok), ok).toBe(true);
    for (const bad of [
      '../x.tex',
      '/etc/passwd.tex',
      'a\\b.tex',
      '.git/config',
      'cap/.hidden.tex',
      'img.png',
      'C:/x.tex',
      'a//b.tex',
      '',
      'a.tex:evil.tex',
      'NUL.tex',
      'dir./x.tex',
      'run.lua',
      'c.json',
    ])
      expect(isCollabPath(bad), bad).toBe(false);
  });

  test('seeds files and a guest receives them as remote changes', () => {
    const host = make();
    host.s.setLocal('main.tex', 'olá');
    host.s.setLocal('cap/um.tex', 'capítulo');
    const guest = make();
    link(host.s.doc, guest.s.doc);
    expect(guest.s.paths()).toEqual(['cap/um.tex', 'main.tex']);
    expect(guest.s.content('main.tex')).toBe('olá');
    expect(guest.received.map(([p]) => p).sort()).toEqual(['cap/um.tex', 'main.tex']);
    expect(host.received).toEqual([]); // alterações locais não voltam como remotas
  });

  test('concurrent edits to the same file converge on both sides', () => {
    const a = make();
    const b = make();
    a.s.setLocal('main.tex', 'linha 1\nlinha 2');
    link(a.s.doc, b.s.doc);
    // Edições simultâneas em pontos diferentes (sem rede entre elas).
    const doc = a.s.doc;
    const ta = a.s.text('main.tex')!;
    const tb = b.s.text('main.tex')!;
    doc.off('update', () => undefined);
    ta.insert(0, 'A: ');
    tb.insert(tb.length, ' :B');
    expect(a.s.content('main.tex')).toBe(b.s.content('main.tex'));
    expect(a.s.content('main.tex')).toBe('A: linha 1\nlinha 2 :B');
    expect(b.received.some(([, c]) => c.startsWith('A: '))).toBe(true);
  });

  test('a new file created by one side appears on the other', () => {
    const a = make();
    const b = make();
    link(a.s.doc, b.s.doc);
    b.s.setLocal('novo.tex', 'x');
    expect(a.s.content('novo.tex')).toBe('x');
    expect(a.received).toEqual([['novo.tex', 'x']]);
  });

  test('unsafe paths and oversized files from the network never reach the app', () => {
    const host = make();
    const guest = make();
    link(host.s.doc, guest.s.doc);
    host.s.doc.transact(() => {
      for (const evil of ['../escape.tex', '.git/config', 'x.exe']) {
        const t = new Y.Text();
        host.s.files.set(evil, t);
        t.insert(0, 'mal');
      }
    });
    expect(guest.received).toEqual([]);
    expect(guest.s.paths()).toEqual([]);
    expect(host.s.setLocal('grande.tex', 'x'.repeat(2_000_001))).toBe(false);
  });

  test('receiving side enforces limits and value types', () => {
    const host = make();
    const guest = make();
    link(host.s.doc, guest.s.doc);
    host.s.doc.transact(() => {
      host.s.files.set('numero.tex', 5 as unknown as Y.Text);
      const big = new Y.Text();
      host.s.files.set('enorme.tex', big);
      big.insert(0, 'x'.repeat(2_000_001));
    });
    expect(guest.received).toEqual([]);
    expect(guest.s.paths()).toEqual([]);
    host.s.doc.transact(() => {
      for (let i = 0; i < MAX_COLLAB_FILES + 20; i++) {
        const t = new Y.Text();
        host.s.files.set(`f${i}.tex`, t);
        t.insert(0, 'y');
      }
    });
    expect(guest.s.paths()).toHaveLength(MAX_COLLAB_FILES);
  });

  test('caps the number of shared files', () => {
    const a = make();
    for (let i = 0; i < MAX_COLLAB_FILES + 5; i++) a.s.setLocal(`f${i}.tex`, 'x');
    expect(a.s.paths()).toHaveLength(MAX_COLLAB_FILES);
  });
});
