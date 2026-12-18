import { describe, expect, test } from 'vitest';
import { shortcutLabel } from './shortcut';

describe('shortcutLabel', () => {
  test('keeps Ctrl/Alt outside macOS', () => {
    expect(shortcutLabel('Ctrl+Alt+J', false)).toBe('Ctrl+Alt+J');
  });
  test('uses command/option symbols on macOS', () => {
    expect(shortcutLabel('Ctrl+Enter', true)).toBe('⌘Enter');
    expect(shortcutLabel('Ir para o PDF (Ctrl+Alt+J)', true)).toBe('Ir para o PDF (⌘⌥J)');
  });
});
