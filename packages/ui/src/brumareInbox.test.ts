import { describe, expect, test } from 'vitest';
import { isInboxName } from './brumareInbox';

describe('caixa de entrada do BrUMaRe', () => {
  test('aceita só imagem ou PDF com nome simples', () => {
    expect(isInboxName('fig-dos.png')).toBe(true);
    expect(isInboxName('bandas_1.PDF')).toBe(true);
    expect(isInboxName('../x.png')).toBe(false);
    expect(isInboxName('a/b.png')).toBe(false);
    expect(isInboxName('script.js')).toBe(false);
    expect(isInboxName('.png')).toBe(false);
  });
});
