import { AppAccountClient } from 'capivatex-sync';
import { el, goTo, onSubmit, requireClient, saveSession, say } from './common';

let session: Awaited<ReturnType<AppAccountClient['sessionFromTokens']>> | null = null;
const c = requireClient();
if (c) {
  const tokens = (() => {
    try {
      return AppAccountClient.parseTokenFragment(location.hash);
    } catch (err) {
      say('msg', err instanceof Error ? err.message : String(err));
      return null;
    }
  })();
  // Tira os tokens da barra de endereço (histórico, referer).
  history.replaceState(null, '', location.pathname);
  if (tokens && tokens.type !== 'recovery') {
    say('msg', 'Este link não serve para redefinir senha.');
  } else if (tokens) {
    c.sessionFromTokens(tokens.accessToken, tokens.refreshToken, tokens.expiresIn).then(
      (s) => {
        session = s;
        el('form').hidden = false;
      },
      (err: unknown) => say('msg', err instanceof Error ? err.message : String(err)),
    );
  }
}

onSubmit('form', async () => {
  if (!c || !session) return say('msg', 'Link inválido ou já utilizado.');
  const password = el<HTMLInputElement>('password').value;
  if (password.length < 8) return say('msg', 'Use pelo menos 8 caracteres na senha.');
  if (password !== el<HTMLInputElement>('confirm').value)
    return say('msg', 'As senhas não coincidem.');
  const user = await c.updateProfile(session, { password });
  saveSession({ ...session, user });
  goTo('conta.html');
});
