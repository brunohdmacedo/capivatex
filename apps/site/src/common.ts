import { AppAccountClient, type AppSession, type SocialProvider } from 'capivatex-sync';

interface SiteConfig {
  url: string;
  anonKey: string;
  appUrl?: string;
}
declare global {
  interface Window {
    CAPIVATEX_ACCOUNT?: SiteConfig;
  }
}

const SESSION_KEY = 'capivatex.site.session.v1';
const PKCE_KEY = 'capivatex.site.pkce.v1';

/** Cliente do servidor de contas, ou null se `config.js` ainda não foi preenchido. */
export function client(): AppAccountClient | null {
  const config = window.CAPIVATEX_ACCOUNT;
  if (!config?.url || !config.anonKey) return null;
  return new AppAccountClient(config, (url, init) => fetch(url, init));
}

export const loadSession = (): AppSession | null => {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AppSession) : null;
  } catch {
    return null;
  }
};
export const saveSession = (session: AppSession): void =>
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
export const clearSession = (): void => localStorage.removeItem(SESSION_KEY);

/** Endereço de outra página do site, relativo à atual. */
export const pageUrl = (name: string): string => new URL(name, location.href).href;
export const goTo = (name: string): void => location.assign(pageUrl(name));

/** Só HTTPS: evita `javascript:` e similares vindos de um config.js adulterado. */
export function appLink(): string | null {
  const raw = window.CAPIVATEX_ACCOUNT?.appUrl;
  try {
    return raw && new URL(raw).protocol === 'https:' ? raw : null;
  } catch {
    return null;
  }
}

export function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} não existe na página`);
  return node as T;
}

export function say(id: string, text: string, kind: 'error' | 'ok' = 'error'): void {
  const node = el(id);
  node.textContent = text;
  node.className = `msg ${kind}`;
}

/** Avisa se o servidor ainda não foi configurado; devolve o cliente quando está pronto. */
export function requireClient(messageId = 'msg'): AppAccountClient | null {
  const c = client();
  if (!c) say(messageId, 'Servidor de contas não configurado (edite config.js).');
  return c;
}

/** Liga um formulário: bloqueia o botão durante o envio e mostra o erro em português. */
export function onSubmit(formId: string, handler: () => Promise<void>, messageId = 'msg'): void {
  const form = el<HTMLFormElement>(formId);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const button = form.querySelector<HTMLButtonElement>('button[type=submit]');
    if (button) button.disabled = true;
    say(messageId, '', 'ok');
    handler()
      .catch((err: unknown) => say(messageId, err instanceof Error ? err.message : String(err)))
      .finally(() => {
        if (button) button.disabled = false;
      });
  });
}

/** Login social: guarda o verifier PKCE e vai ao provedor; a volta é tratada em conta.html. */
export async function startSocial(provider: SocialProvider, messageId = 'msg'): Promise<void> {
  const c = requireClient(messageId);
  if (!c) return;
  try {
    const { url, verifier } = await c.socialUrl(provider, pageUrl('conta.html'));
    sessionStorage.setItem(PKCE_KEY, verifier);
    location.assign(url);
  } catch (err) {
    say(messageId, err instanceof Error ? err.message : String(err));
  }
}

export function bindSocialButtons(messageId = 'msg'): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-social]')) {
    button.addEventListener(
      'click',
      () => void startSocial(button.dataset.social as SocialProvider, messageId),
    );
  }
}

/** Se a URL traz `?code=` do login social, troca pelo token (PKCE) e limpa a URL. */
export async function finishSocial(c: AppAccountClient): Promise<AppSession | null> {
  const search = location.search;
  const query = new URLSearchParams(search);
  if (!query.has('code') && !query.has('error') && !query.has('error_code')) return null;
  const verifier = sessionStorage.getItem(PKCE_KEY);
  sessionStorage.removeItem(PKCE_KEY);
  history.replaceState(null, '', location.pathname);
  const code = AppAccountClient.parseSocialRedirect(search);
  if (!verifier) throw new Error('Login social expirou: tente de novo.');
  const session = await c.exchangeSocial(code, verifier);
  saveSession(session);
  return session;
}
