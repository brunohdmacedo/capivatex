import type { OAuthLauncher } from 'capivatex-core';

const CHANNEL = 'capivatex-oauth';
const POPUP_NAME = 'capivatex-oauth';
const TIMEOUT_MS = 5 * 60_000;

/** O Google volta para a própria página do app; ela fica registrada como URI de redirecionamento. */
const redirectUri = (): string => `${location.origin}${import.meta.env.BASE_URL}`;

/**
 * Chamado na carga da página: se esta janela é o popup de autorização que acabou de
 * voltar do Google, entrega o resultado à aba principal e fecha. Devolve true se tratou.
 */
export function handleOAuthPopup(): boolean {
  const params = new URLSearchParams(location.search);
  // `window.opener` pode ser cortado pelo Google (COOP); o nome da janela e o state identificam o popup.
  if (
    window.name !== POPUP_NAME ||
    !params.has('state') ||
    !(params.has('code') || params.has('error'))
  ) {
    return false;
  }
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(location.search);
  channel.close();
  window.close();
  return true;
}

export const webOAuth: OAuthLauncher = {
  prepare: async () => redirectUri(),
  authorize(url) {
    return new Promise<string>((resolve, reject) => {
      const channel = new BroadcastChannel(CHANNEL);
      const done = (action: () => void) => {
        clearTimeout(timer);
        channel.close();
        action();
      };
      const timer = setTimeout(
        () => done(() => reject(new Error('Tempo esgotado esperando a autorização.'))),
        TIMEOUT_MS,
      );
      channel.onmessage = (e: MessageEvent<string>) => done(() => resolve(e.data));
      if (!window.open(url, POPUP_NAME, 'popup,width=520,height=680')) {
        done(() => reject(new Error('O navegador bloqueou a janela de autorização.')));
      }
    });
  },
};
