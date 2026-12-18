import { bindSocialButtons, el, goTo, onSubmit, requireClient, saveSession, say } from './common';

bindSocialButtons();
onSubmit('form', async () => {
  const c = requireClient();
  if (!c) return;
  const password = el<HTMLInputElement>('password').value;
  if (password.length < 8) return say('msg', 'Use pelo menos 8 caracteres na senha.');
  if (password !== el<HTMLInputElement>('confirm').value)
    return say('msg', 'As senhas não coincidem.');
  const result = await c.signUp(
    el<HTMLInputElement>('email').value,
    password,
    el<HTMLInputElement>('name').value,
  );
  if (result.session) {
    saveSession(result.session);
    goTo('conta.html');
  } else {
    say('msg', 'Conta criada! Confirme o e-mail que enviamos e depois entre.', 'ok');
  }
});
