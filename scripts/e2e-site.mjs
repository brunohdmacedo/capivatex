#!/usr/bin/env node
// E2E do site de contas (capivatech.github.io): serve o build estático e o exercita num
// Chromium real contra um servidor Supabase falso (com CORS). Nada vai a serviços reais.
// Pré-requisito: pnpm --filter capivatex-site build
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startFakeAccounts } from '../packages/sync/src/testAccountServer.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'apps', 'site', 'dist');
if (!existsSync(join(dist, 'conta.html'))) {
  console.error('Build ausente: rode "pnpm --filter capivatex-site build".');
  process.exit(1);
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const fake = await startFakeAccounts();
// Cópia de teste: aponta config.js para o servidor falso e libera-o na CSP (só nesta cópia).
const site = mkdtempSync(join(tmpdir(), 'capivatex-site-'));
cpSync(dist, site, { recursive: true });
writeFileSync(
  join(site, 'config.js'),
  `window.CAPIVATEX_ACCOUNT = ${JSON.stringify({ url: fake.url, anonKey: fake.anonKey, appUrl: 'https://example.com/app/' })};`,
);
for (const f of readdirSync(site).filter((n) => n.endsWith('.html'))) {
  const p = join(site, f);
  writeFileSync(p, readFileSync(p, 'utf8').replace('https://*.supabase.co', 'http://127.0.0.1:*'));
}
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
};
const web = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname.replace(/^\/+/, '') || 'index.html';
  try {
    const body = readFileSync(join(site, path));
    res
      .writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' })
      .end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${web.address().port}/`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on(
    'console',
    (m) =>
      m.type() === 'error' &&
      !/grant_type=password/.test(m.location().url ?? '') && // 400 esperado: senha errada de propósito
      errors.push(m.text() + ' @' + (m.location().url || '')),
  );

  // Cadastro
  await page.goto(`${BASE}cadastro.html`);
  await page.fill('#name', 'Ana Teste');
  await page.fill('#email', 'ana@example.com');
  await page.fill('#password', 'senha-forte-1');
  await page.fill('#confirm', 'outra-senha-9');
  await page.click('button[type=submit]');
  check('cadastro recusa senhas diferentes', /não coincidem/.test(await page.textContent('#msg')));
  await page.fill('#confirm', 'senha-forte-1');
  await page.click('button[type=submit]');
  await page.waitForURL('**/conta.html');
  await page.locator('#account').waitFor();
  check(
    'cadastro leva à página da conta',
    (await page.textContent('#who-email')) === 'ana@example.com',
  );
  check(
    'mostra o nome e o login por e-mail',
    (await page.textContent('#who-name')) === 'Ana Teste',
  );
  check(
    'link para o app só com HTTPS',
    (await page.getAttribute('#open-app', 'href')) === 'https://example.com/app/',
  );

  // Alterar nome e senha
  await page.fill('#name', 'Ana Maria');
  await page.click('#profile-form button');
  await page.waitForFunction(() => document.getElementById('who-name').textContent === 'Ana Maria');
  check('altera o nome', true);
  await page.fill('#password', 'senha-nova-22');
  await page.click('#password-form button');
  await page.waitForFunction(() =>
    /Senha alterada/.test(document.getElementById('msg').textContent),
  );
  check('altera a senha', true);

  // Sair e entrar
  await page.click('#signout');
  await page.waitForURL('**/entrar.html');
  check('sair limpa a sessão local', (await page.evaluate(() => localStorage.length)) === 0);
  await page.fill('#email', 'ana@example.com');
  await page.fill('#password', 'senha-forte-1');
  await page.click('button[type=submit]');
  await page.waitForFunction(() => /incorretos/.test(document.getElementById('msg').textContent));
  check('senha antiga não entra mais', true);
  await page.fill('#password', 'senha-nova-22');
  await page.click('button[type=submit]');
  await page.waitForURL('**/conta.html');
  check('entra com a senha nova', true);

  // Sem sessão, a conta manda para o login
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE}conta.html`);
  await page.waitForURL('**/entrar.html');
  check('conta sem sessão redireciona ao login', true);

  // Recuperação: mesma resposta para e-mail inexistente
  await page.goto(`${BASE}recuperar.html`);
  await page.fill('#email', 'ninguem@example.com');
  await page.click('button[type=submit]');
  await page.waitForFunction(() => /Se o e-mail/.test(document.getElementById('msg').textContent));
  check('recuperação não revela se o e-mail existe', true);

  // Link de redefinição (fragmento com tokens) e remoção dos tokens da barra de endereço
  const login = await fetch(`${fake.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: fake.anonKey, 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'ana@example.com', password: 'senha-nova-22' }),
  }).then((r) => r.json());
  await page.goto(
    `${BASE}redefinir.html#access_token=${login.access_token}&refresh_token=${login.refresh_token}&expires_in=3600&type=recovery`,
  );
  await page.locator('#form').waitFor({ state: 'visible' });
  check('tokens saem da barra de endereço', !page.url().includes('access_token'));
  await page.fill('#password', 'senha-final-33');
  await page.fill('#confirm', 'senha-final-33');
  await page.click('button[type=submit]');
  await page.waitForURL('**/conta.html');
  check('redefinir senha pelo link leva à conta', true);

  await page.goto(`${BASE}redefinir.html#error_code=otp_expired`);
  await page.waitForFunction(() => /expirou/.test(document.getElementById('msg').textContent));
  check('link expirado mostra mensagem clara', await page.locator('#form').isHidden());

  // Login social (PKCE): vai ao provedor, volta com ?code= e troca pelo token
  await page.evaluate(() => localStorage.clear());
  await page.route('**/auth/v1/authorize**', async (route) => {
    const code = fake.socialLogin('gabi@example.com', route.request().url());
    const redirect = new URL(new URL(route.request().url()).searchParams.get('redirect_to'));
    redirect.searchParams.set('code', code);
    await route.fulfill({ status: 302, headers: { location: redirect.href } });
  });
  await page.goto(`${BASE}entrar.html`);
  await page.click('[data-social=google]');
  await page.waitForURL('**/conta.html');
  await page.locator('#account').waitFor();
  check(
    'login social conclui com PKCE',
    (await page.textContent('#who-email')) === 'gabi@example.com',
  );
  check('conta social não mostra troca de senha', await page.locator('#password-card').isHidden());
  check('código sai da URL após o login', !page.url().includes('code='));

  // Link que não é de recuperação não abre o formulário de nova senha
  await page.goto(
    `${BASE}redefinir.html#access_token=a&refresh_token=b&expires_in=3600&type=signup`,
  );
  await page.waitForFunction(() => /não serve/.test(document.getElementById('msg').textContent));
  check('link de outro tipo não redefine senha', await page.locator('#form').isHidden());

  // Anti-clickjacking: dentro de um iframe a página não aparece
  await page.setContent(
    `<iframe id="f" src="${BASE}entrar.html" width="600" height="600"></iframe>`,
  );
  const frame = await (await page.waitForSelector('#f')).contentFrame();
  await frame.waitForLoadState('load');
  check('página não é exibida dentro de iframe', !(await frame.locator('main').isVisible()));

  // Segurança básica
  await page.goto(`${BASE}entrar.html`);
  const csp = await page.getAttribute('meta[http-equiv=Content-Security-Policy]', 'content');
  check(
    'CSP bloqueia scripts de terceiros',
    /script-src 'self'/.test(csp ?? '') && !/unsafe-inline/.test(csp ?? ''),
  );
  check('sem erros no console/página', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (err) {
  check('execução sem exceções', false, err instanceof Error ? err.message : String(err));
} finally {
  await browser.close();
  web.close();
  await fake.close();
  rmSync(site, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length ? 1 : 0);
