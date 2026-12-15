import { bindSocialButtons, el, goTo, onSubmit, requireClient, saveSession } from './common';

bindSocialButtons();
onSubmit('form', async () => {
  const c = requireClient();
  if (!c) return;
  saveSession(
    await c.signIn(el<HTMLInputElement>('email').value, el<HTMLInputElement>('password').value),
  );
  goTo('conta.html');
});
