import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { Platform } from 'capivatex-core';
import { translate, type MessageKey } from './i18n';
import { createAppStore, type AppState, type AppStore } from './store';

const StoreContext = createContext<AppStore | null>(null);

export function AppStoreProvider({
  platform,
  children,
}: {
  platform: Platform;
  children: ReactNode;
}) {
  const [store] = useState(() => createAppStore(platform));
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useApp<T>(selector: (s: AppState) => T): T {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useApp precisa estar dentro de <AppStoreProvider>');
  return useStore(store, selector);
}

export function useT(): (key: MessageKey) => string {
  const locale = useApp((s) => s.settings.locale);
  return (key) => translate(locale, key);
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => globalThis.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mql = globalThis.matchMedia?.(query);
    if (!mql) return;
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/** Resolve o tema efetivo e aplica a classe .dark no <html>. */
export function useResolvedDark(): boolean {
  const theme = useApp((s) => s.settings.theme);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);
  return dark;
}
