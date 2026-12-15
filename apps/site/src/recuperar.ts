import { el, onSubmit, pageUrl, requireClient, say } from './common';

onSubmit('form', async () => {
  const c = requireClient();
  if (!c) return;
  await c.recover(el<HTMLInputElement>('email').value, pageUrl('redefinir.html'));
  // Mesma resposta exista ou não a conta: não revela quem tem cadastro.
  say('msg', 'Se o e-mail estiver cadastrado, enviamos o link para criar uma nova senha.', 'ok');
});
