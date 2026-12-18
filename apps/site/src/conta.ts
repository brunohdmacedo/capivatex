import type { AppSession } from 'capivatex-sync';
import {
  appLink,
  clearSession,
  client,
  el,
  finishSocial,
  goTo,
  loadSession,
  onSubmit,
  saveSession,
  say,
} from './common';

function render(session: AppSession): void {
  el('loading').hidden = true;
  el('account').hidden = false;
  el('who-email').textContent = session.user.email;
  el('who-name').textContent = session.user.name || '—';
  el('who-provider').textContent =
    session.user.provider === 'azure' ? 'Microsoft' : (session.user.provider ?? 'e-mail');
  el<HTMLInputElement>('name').value = session.user.name ?? '';
  // Troca de senha só existe para contas de e-mail; as sociais usam a senha do provedor.
  el('password-card').hidden = session.user.provider !== 'email';
  const link = appLink();
  const open = el<HTMLAnchorElement>('open-app');
  if (link) open.href = link;
  else open.hidden = true;
}

async function main(): Promise<void> {
  const c = client();
  if (!c) {
    el('loading').hidden = true;
    say('msg', 'Servidor de contas não configurado (edite config.js).');
    return;
  }
  let session = await finishSocial(c).catch((err: unknown) => {
    say('msg', err instanceof Error ? err.message : String(err));
    return null;
  });
  session ??= loadSession();
  if (!session) return goTo('entrar.html');
  try {
    session = await c.validSession(session, saveSession);
  } catch {
    clearSession();
    return goTo('entrar.html');
  }
  render(session);

  onSubmit('profile-form', async () => {
    const user = await c.updateProfile(session!, { name: el<HTMLInputElement>('name').value });
    session = { ...session!, user };
    saveSession(session);
    render(session);
    say('msg', 'Nome atualizado.', 'ok');
  });
  onSubmit('password-form', async () => {
    const password = el<HTMLInputElement>('password').value;
    if (password.length < 8) return say('msg', 'Use pelo menos 8 caracteres na senha.');
    await c.updateProfile(session!, { password });
    el<HTMLInputElement>('password').value = '';
    say('msg', 'Senha alterada.', 'ok');
  });
  el('signout').addEventListener('click', () => {
    // Sai localmente mesmo se a rede falhar.
    void c
      .signOut(session!)
      .catch(() => undefined)
      .finally(() => {
        clearSession();
        goTo('entrar.html');
      });
  });
}

void main();
