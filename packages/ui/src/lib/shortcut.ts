/** Mac usa ⌘/⌥ onde Windows e Linux usam Ctrl/Alt (o editor já aceita ⌘ via "Mod-"). */
export const IS_MAC =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);

export function shortcutLabel(text: string, mac: boolean = IS_MAC): string {
  return mac ? text.replace(/Ctrl\+?/g, '⌘').replace(/Alt\+?/g, '⌥') : text;
}
