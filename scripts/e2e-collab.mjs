#!/usr/bin/env node
// E2E da colaboração P2P: dois navegadores isolados, servidor de sinalização local (y-webrtc) e
// WebRTC real entre eles. Pré-requisito: pnpm --filter capivatex-web build
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const WEB = 4174;
const SIGNAL = 4444;
const BASE = `http://127.0.0.1:${WEB}/`;
const require = createRequire(join(root, 'packages', 'ui', 'package.json'));
const signalingScript = join(dirname(require.resolve('y-webrtc')), '..', 'bin', 'server.js');

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

let webOutput = '';
const web = spawn(
  `pnpm --filter capivatex-web exec vite preview --port ${WEB} --strictPort --bypass-lock --host 127.0.0.1`,
  {
    cwd: root,
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  },
);
for (const stream of [web.stdout, web.stderr]) {
  stream.on('data', (chunk) => {
    webOutput = (webOutput + chunk).slice(-4000);
  });
}
const signaling = spawn(process.execPath, [signalingScript], {
  env: { ...process.env, PORT: String(SIGNAL), HOST: '127.0.0.1' },
  stdio: 'ignore',
});

async function waitUp(url) {
  let last = 'sem resposta';
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
      last = `HTTP ${res.status}`;
    } catch (err) {
      last =
        err instanceof Error ? `${err.message} (${err.cause?.code ?? 'sem código'})` : String(err);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(
    `servidor não respondeu: ${url} — ${last}\n--- saída do vite preview ---\n${webOutput}`,
  );
}

// Texto do editor sem os rótulos dos cursores remotos (que são parte da tela, não do documento).
const editorText = (page) =>
  page.evaluate(() => {
    const clone = document.querySelector('.cm-content').cloneNode(true);
    clone.querySelectorAll('.cm-ySelectionInfo, .cm-ySelectionCaret').forEach((n) => n.remove());
    return clone.textContent;
  });

async function newProject(page, name, template) {
  await page.goto(BASE);
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name').fill(name);
  await page.getByTestId(`template-${template}`).click();
  await page.getByTestId('create-project').click();
  await page.getByTestId('code-editor').waitFor();
}

const waitText = (page, needle, ms = 20_000) =>
  page.waitForFunction(
    (n) => document.querySelector('.cm-content')?.textContent?.includes(n),
    needle,
    { timeout: ms },
  );

let browser;
let pages = {};
try {
  await waitUp(BASE);
  browser = await chromium.launch({ headless: true });
  const hostCtx = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  const guestCtx = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();
  pages = { host, guest };
  for (const [who, p] of [
    ['host', host],
    ['guest', guest],
  ]) {
    p.on('pageerror', (e) => console.log(`[pageerror ${who}] ${e.message}`));
  }

  await newProject(host, 'Colab anfitriao', 'article');
  await newProject(guest, 'Colab convidado', 'letter');

  // Convite exige servidor de sinalização seguro: http/ws remoto é recusado.
  await host.getByTestId('open-collab').click();
  await host.getByTestId('collab-signaling').fill('ws://example.com:4444');
  await host.getByTestId('collab-host').click();
  check(
    'sinalização ws:// fora da máquina local é recusada',
    (await host.getByTestId('collab-invite').count()) === 0,
  );

  await host.getByTestId('collab-signaling').fill(`ws://127.0.0.1:${SIGNAL}`);
  await host.getByTestId('collab-host').click();
  const invite = await host.getByTestId('collab-invite').inputValue();
  check('anfitrião recebe um convite', invite.startsWith('capivatex1.'));
  check('convite não carrega o texto do projeto', !invite.includes('Introdu'));

  await guest.getByTestId('open-collab').click();
  await guest.getByTestId('collab-code').fill('capivatex1.lixo');
  await guest.getByTestId('collab-join').click();
  check('convite adulterado não conecta', (await guest.getByTestId('collab-stop').count()) === 0);
  await guest.getByTestId('collab-code').fill(invite);
  await guest.getByTestId('collab-join').click();

  await host.waitForFunction(
    () => document.querySelector('[data-testid=collab-peers]')?.textContent === '1',
    null,
    { timeout: 30_000 },
  );
  check('anfitrião vê 1 colega (WebRTC)', true);
  await guest.waitForFunction(
    () => document.querySelector('[data-testid=collab-peers]')?.textContent === '1',
    null,
    { timeout: 30_000 },
  );
  check('convidado vê o anfitrião conectado', true);
  await host.keyboard.press('Escape');
  await guest.keyboard.press('Escape');

  // Os arquivos do anfitrião chegam ao convidado (substituem os de mesmo nome).
  await waitText(guest, 'Introdu');
  check('texto do anfitrião chega ao convidado', true);

  // Edição simultânea nos dois sentidos.
  await host.locator('.cm-content').first().click();
  await host.keyboard.press('Control+Home');
  await host.keyboard.type('%HOSTMARK\n');
  await waitText(guest, 'HOSTMARK');
  check('edição do anfitrião aparece no convidado', true);

  await guest.locator('.cm-content').first().click();
  await guest.keyboard.press('Control+Home');
  await guest.keyboard.type('%GUESTMARK\n');
  await waitText(host, 'GUESTMARK');
  check('edição do convidado aparece no anfitrião', true);

  await host.keyboard.type('x'); // sem exceção ao seguir digitando após receber remoto
  await guest.waitForTimeout(500);
  check(
    'os dois ficam com o mesmo texto',
    (await editorText(host)).replace(/x/g, '') === (await editorText(guest)).replace(/x/g, ''),
  );

  // Encerrar volta ao editor normal e preserva o texto.
  await host.getByTestId('open-collab').click();
  await host.getByTestId('collab-stop').click();
  await host.keyboard.press('Escape');
  check('encerrar mantém o texto no editor', /HOSTMARK/.test(await editorText(host)));
} catch (err) {
  check('execução sem exceções', false, err instanceof Error ? err.message : String(err));
  for (const [who, p] of Object.entries(pages)) {
    const text = await editorText(p).catch(() => '?');
    console.log(
      `[${who}] ${text.length} chars; começo: ${JSON.stringify(text.slice(0, 60))}; fim: ${JSON.stringify(text.slice(-60))}`,
    );
  }
} finally {
  await browser?.close();
  signaling.kill();
  web.kill();
  if (process.platform !== 'win32') {
    try {
      process.kill(-web.pid);
    } catch {
      /* já encerrou */
    }
  }
  if (process.platform === 'win32') {
    spawnSync('powershell', [
      '-NoProfile',
      '-Command',
      `Get-NetTCPConnection -LocalPort ${WEB},${SIGNAL} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`,
    ]);
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length ? 1 : 0);
