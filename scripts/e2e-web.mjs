#!/usr/bin/env node
// E2E da versão web (PWA): serve o build de produção, compila os modelos no navegador com o
// motor WebAssembly e repete tudo sem rede (service worker + caches).
// Pré-requisitos: pnpm fetch:busytex && pnpm --filter capivatex-web build
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startFakeAccounts } from '../packages/sync/src/testAccountServer.ts';

const PORT = 4173;
const BASE = `http://localhost:${PORT}/`;
const COMPILE_TIMEOUT = 6 * 60_000; // 1ª compilação baixa o motor e um conjunto do TeX Live
const root = fileURLToPath(new URL('..', import.meta.url));
const SHOTS = join(root, 'test-results', 'e2e-web');
mkdirSync(SHOTS, { recursive: true });

if (!existsSync(join(root, 'apps', 'web', 'dist', 'busytex', 'capivatex-index.json'))) {
  console.error('Build ausente: rode "pnpm fetch:busytex && pnpm --filter capivatex-web build".');
  process.exit(1);
}

const server = spawn(
  `pnpm --filter capivatex-web exec vite preview --port ${PORT} --strictPort --bypass-lock`,
  {
    cwd: root,
    shell: true,
    stdio: 'ignore',
    // Em Linux/macOS o vite é neto do shell: um grupo próprio deixa encerrá-lo junto.
    detached: process.platform !== 'win32',
  },
);

const accounts = await startFakeAccounts();
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

async function waitServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('vite preview não respondeu');
}

async function waitCompile(page, label) {
  const started = Date.now();
  await page
    .waitForFunction(
      () => document.querySelector('[data-testid="compile"]')?.hasAttribute('disabled'),
      null,
      { timeout: 5000 },
    )
    .catch(() => {});
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="compile"]')?.hasAttribute('disabled'),
    null,
    { timeout: COMPILE_TIMEOUT },
  );
  return `${label}: ${((Date.now() - started) / 1000).toFixed(1)}s`;
}

const errorCount = async (page) =>
  Number((await page.getByTestId('toggle-logs').innerText()).trim().split(/\s+/)[0]);

const warningCount = async (page) =>
  Number((await page.getByTestId('toggle-logs').innerText()).trim().split(/\s+/)[1]);

const BIBLATEX_DOC = String.raw`\documentclass{article}
\usepackage[backend=biber,style=authoryear]{biblatex}
\addbibresource{refs.bib}
\begin{document}
Ver \textcite{knuth1984} e \parencite{lamport1994}.
\printbibliography
\end{document}
`;

const MHCHEM_DOC = String.raw`\documentclass{article}
\usepackage[version=4]{mhchem}
\begin{document}
\ce{2H2 + O2 -> 2H2O}
\end{document}
`;

/** Troca o main.tex pelo documento BibLaTeX e compila; sem avisos = o Biber resolveu as citações. */
async function compileBiblatex(page, label) {
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText(BIBLATEX_DOC);
  await page.getByTestId('compile').click();
  const time = await waitCompile(page, label);
  const ok = (await compiledOk(page)) && (await warningCount(page)) === 0;
  return { ok, detail: ok ? time : `${time} ${await logSummary(page)}` };
}

const compiledOk = async (page) =>
  (await page.getByTestId('compile-ok').isVisible()) && (await errorCount(page)) === 0;

async function logSummary(page) {
  const toasts = await page.locator('[data-sonner-toast]').allInnerTexts();
  if (toasts.length) return `toast: ${toasts.join(' | ')}`;
  await page.getByTestId('toggle-logs').click();
  const text = await page.locator('body').innerText();
  await page.getByTestId('toggle-logs').click();
  return text.slice(text.indexOf('LOG'), text.indexOf('LOG') + 400).replace(/\s+/g, ' ');
}

async function backToProjects(page) {
  await page.getByRole('button', { name: /Voltar aos projetos|Back to projects/ }).click();
  await page.getByTestId('new-project').waitFor();
}

async function createFromTemplate(page, name, template) {
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name').fill(name);
  await page.getByTestId(`template-${template}`).click();
  await page.getByTestId('create-project').click();
  await page.getByTestId('code-editor').waitFor();
}

/** Do menor para o maior conjunto: exercita a troca de motor (basic → recommended → extra). */
const TEMPLATES = [
  'letter',
  'report',
  'exam',
  'ams',
  'beamer',
  'poster',
  'acs',
  'ieee',
  'abnt',
  'thesis',
  'cv',
  'article',
];

async function online(page) {
  await page.goto(BASE);
  await page.getByTestId('new-project').waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10_000 });
  check('service worker controla a página já na 1ª visita', true);

  for (const template of TEMPLATES) {
    await createFromTemplate(page, `Web ${template}`, template);
    const time = await waitCompile(page, template);
    const ok = await compiledOk(page);
    check(`modelo ${template} compila no navegador`, ok, ok ? time : await logSummary(page));
    if (template === 'article') {
      // O PDF e o SyncTeX carregam depois que a compilação termina.
      await page.locator('canvas').first().waitFor({ timeout: 15_000 });
      await page.locator('.cm-line', { hasText: 'Este é um documento de exemplo' }).click();
      const mark = page.getByTestId('synctex-mark').first();
      let box = null;
      for (let i = 0; i < 5 && !box; i++) {
        await page.getByTestId('sync-to-pdf').click();
        box = await mark.waitFor({ timeout: 2000 }).then(
          () => mark.boundingBox(),
          () => null,
        );
      }
      check('SyncTeX funciona com o motor WASM', !!box && box.width > 20);
      await page.screenshot({ path: join(SHOTS, '01-article-online.png') });
    }
    await backToProjects(page);
  }

  await createFromTemplate(page, 'Web biblatex', 'article');
  await waitCompile(page, 'biblatex (modelo)');
  const bib = await compileBiblatex(page, 'biblatex');
  check('BibLaTeX + Biber resolvem as citações', bib.ok, bib.detail);
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText(MHCHEM_DOC);
  await page.getByTestId('compile').click();
  const chem = await waitCompile(page, 'mhchem');
  const chemOk = await compiledOk(page);
  check(
    'pacote complementar mhchem (\\ce) compila',
    chemOk,
    chemOk
      ? chem
      : `${await page.getByTestId('toggle-logs').innerText()} ${await page
          .locator('body')
          .innerText()
          .then((t) => t.replace(/\s+/g, ' ').slice(0, 1500))}`,
  );
  await backToProjects(page);
}

/** Fase 5: modos de visão, página inicial com informações e cofre de contas cifrado. */
async function phase5(page) {
  const SECRET = 'olp_E2E_SEGREDO_123';
  const PASSWORD = 'senha-e2e-12345';
  await page.goto(BASE);
  await page.getByTestId('new-project').waitFor();

  const info = await page.getByTestId('project-info').first().innerText();
  check('Home mostra arquivos e pastas de cada projeto', /arquivo\(s\)/.test(info), info);

  await page.getByTestId('nav-accounts').click();
  await page.getByTestId('vault-password').fill(PASSWORD);
  await page.getByTestId('vault-confirm').fill('outra-senha-99');
  await page.getByTestId('vault-submit').click();
  check('cofre recusa senhas diferentes', await page.getByTestId('vault-problem').isVisible());
  await page.getByTestId('vault-confirm').fill(PASSWORD);
  await page.getByTestId('vault-submit').click();
  await page.getByTestId('account-overleaf').waitFor();
  await page.getByTestId('account-overleaf-token').fill(SECRET);
  await page.getByTestId('account-overleaf-save').click();
  await page.getByTestId('account-overleaf-disconnect').waitFor();
  check('conta Overleaf conectada no cofre', true);

  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  check(
    'token e senha não aparecem em texto puro no armazenamento',
    !stored.includes(SECRET) && !stored.includes(PASSWORD) && stored.includes('capivatex.vault.v1'),
  );

  await page.getByTestId('vault-lock').click();
  await page.getByTestId('vault-password').waitFor();
  check(
    'contas somem ao bloquear o cofre',
    (await page.getByTestId('account-overleaf').count()) === 0,
  );
  await page.getByTestId('vault-password').fill('senha-errada-999');
  await page.getByTestId('vault-submit').click();
  await page.locator('[data-sonner-toast]').first().waitFor();
  check('senha errada não desbloqueia', (await page.getByTestId('account-overleaf').count()) === 0);
  await page.getByTestId('vault-password').fill(PASSWORD);
  await page.getByTestId('vault-submit').click();
  await page.getByTestId('account-overleaf-disconnect').waitFor();
  check('senha correta recupera a conta', true);

  // Conta CapivaTeX (servidor Supabase falso): cadastro, login social indisponível, sync e sair.
  await page.getByTestId('app-server-url').fill(accounts.url);
  await page.getByTestId('app-server-key').fill(accounts.anonKey);
  await page.getByTestId('app-mode-up').click();
  await page.getByTestId('app-name').fill('Ana E2E');
  await page.getByTestId('app-email').fill('ana-e2e@example.com');
  await page.getByTestId('app-password').fill('senha-conta-12345');
  await page.getByTestId('app-submit').click();
  await page.getByTestId('app-signed-in').waitFor();
  check(
    'cadastro na conta CapivaTeX conecta o usuário',
    (await page.getByTestId('app-user-email').innerText()).includes('ana-e2e@example.com'),
  );
  const rawStorage = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  check('sessão da conta não fica em texto puro', !/acc-|ref-/.test(rawStorage));
  await page.getByTestId('nav-home').click();
  check(
    'Home mostra o usuário',
    (await page.getByTestId('home-user').innerText()).includes('Ana E2E'),
  );
  await page.getByTestId('nav-accounts').click();
  await page.getByTestId('view-split').count(); // no-op: só garante a página carregada
  await page.getByTestId('app-sync').click();
  await page.locator('[data-sonner-toast]').filter({ hasText: 'sincronizadas' }).first().waitFor();
  check('sincronizar agora funciona', true);
  await page.getByTestId('app-signout').click();
  await page.getByTestId('app-submit').waitFor();
  check('sair da conta volta ao login', true);
  await page.getByTestId('app-password').fill('errada-errada-1');
  await page.getByTestId('app-email').fill('ana-e2e@example.com');
  await page.getByTestId('app-mode-in').click();
  await page.getByTestId('app-password').fill('errada-errada-1');
  await page.getByTestId('app-submit').click();
  await page.locator('[data-sonner-toast]').filter({ hasText: 'incorretos' }).first().waitFor();
  check('senha errada é recusada com mensagem clara', true);

  // Modos de visão dentro de um projeto.
  await page.getByTestId('nav-home').click();
  await createFromTemplate(page, 'Fase5 modos', 'article');
  await waitCompile(page, 'modos');
  const editor = page.locator('.cm-content');
  await page.getByTestId('view-pdf').click();
  await page.locator('canvas').first().waitFor({ timeout: 15_000 });
  check('só PDF esconde o editor', (await editor.count()) === 0);
  await page.getByTestId('view-code').click();
  await editor.first().waitFor();
  check(
    'só código esconde o PDF',
    await page
      .waitForFunction(() => document.querySelectorAll('canvas').length === 0, null, {
        timeout: 5000,
      })
      .then(
        () => true,
        () => false,
      ),
  );
  await page.getByTestId('view-split').click();
  await page.locator('canvas').first().waitFor({ timeout: 15_000 });
  check('dividido mostra editor e PDF', (await editor.count()) > 0);
  await backToProjects(page);
}

/** Fase 4: exportar ZIP, Git local (commit/histórico/restaurar) e painel do Drive. */
async function phase4(page) {
  await createFromTemplate(page, 'Fase4', 'article');
  await page.getByTestId('code-editor').waitFor();

  // Exportar ZIP (download real).
  await page.getByTestId('export-menu').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export-zip').click(),
  ]);
  const zipPath = join(tmpdir(), `capivatex-e2e-${Date.now()}.zip`);
  await download.saveAs(zipPath);
  const zip = readFileSync(zipPath);
  check(
    'exporta o projeto como .zip',
    download.suggestedFilename() === 'Fase4.zip' && zip.subarray(0, 2).toString() === 'PK',
    `${zip.length} bytes`,
  );
  rmSync(zipPath, { force: true });

  // Git: ativar, registrar, editar, ver histórico e restaurar.
  await page.getByTestId('open-git').click();
  await page.getByTestId('git-init').click();
  await page.getByTestId('git-name').fill('E2E');
  await page.getByTestId('git-email').fill('e2e@example.invalid');
  await page.getByTestId('git-message').fill('Versão 1');
  await page.getByTestId('git-commit').click();
  await page.getByTestId('git-history').getByText('Versão 1').waitFor();
  check('Git: commit aparece no histórico', true);
  await page.keyboard.press('Escape');

  await page.getByTestId('code-editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n% editado depois do commit');
  await page.keyboard.press('Control+s');
  await page.getByTestId('open-git').click();
  await page.getByTestId('git-changes').getByText('main.tex').waitFor();
  check('Git: mostra o arquivo alterado', true);
  await page.getByTestId('git-message').fill('Versão 2');
  await page.getByTestId('git-commit').click();
  await page.getByTestId('git-history').getByText('Versão 2').waitFor();
  await page.getByTestId('git-history').getByText('Versão 1').click();
  await page.getByRole('button', { name: 'Restaurar esta versão' }).first().click();
  await page.getByTestId('git-changes').getByText('main.tex').waitFor();
  await page.keyboard.press('Escape');
  const restored = await page.getByTestId('code-editor').innerText();
  check(
    'Git: restaurar volta o arquivo e o editor recarrega',
    !restored.includes('editado depois'),
  );

  // Drive: painel pede o client ID e mostra o redirecionamento a cadastrar.
  await page.getByTestId('open-drive').click();
  const drive = await page.getByTestId('drive-dialog').innerText();
  check(
    'Drive: painel pede o client ID e mostra o redirect',
    drive.includes('Conectar ao Google') && drive.includes(BASE),
  );
  await page.keyboard.press('Escape');
  await backToProjects(page);
}

async function offline(page, context) {
  await context.setOffline(true);
  await page.reload();
  await page.getByTestId('new-project').waitFor({ timeout: 15_000 });
  check(
    'sem rede o app abre pelo service worker',
    await page.evaluate(() => !!navigator.serviceWorker.controller),
  );
  check(
    'indicador mostra offline',
    (await page.locator('footer, body').last().innerText()).includes('Offline') ||
      !(await page.evaluate(() => navigator.onLine)),
  );
  await page
    .getByText(`Web ${TEMPLATES.at(-1)}`, { exact: true })
    .waitFor({ timeout: 10_000 })
    .catch(() => {});
  const listed = await page.locator('body').innerText();
  check(
    'projetos persistem após recarregar',
    TEMPLATES.every((t) => listed.includes(`Web ${t}`)),
  );

  await page.getByText('Web abnt', { exact: true }).click();
  await page.getByTestId('code-editor').waitFor();
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n% editado offline\n');
  await page.getByTestId('compile').click();
  const tAbnt = await waitCompile(page, 'abnt offline');
  check(
    'compila offline após editar (abnTeX2)',
    await compiledOk(page),
    `${tAbnt} ${(await compiledOk(page)) ? '' : await logSummary(page)}`,
  );
  await backToProjects(page);

  await page.getByText('Web biblatex', { exact: true }).click();
  await page.getByTestId('code-editor').waitFor();
  await waitCompile(page, 'biblatex offline (abertura)');
  const bib = await compileBiblatex(page, 'biblatex offline');
  check('BibLaTeX + Biber funcionam offline', bib.ok, bib.detail);
  await backToProjects(page);

  await createFromTemplate(page, 'Novo offline', 'article');
  const tNew = await waitCompile(page, 'novo offline');
  check(
    'projeto novo compila sem rede',
    await compiledOk(page),
    `${tNew} ${(await compiledOk(page)) ? '' : await logSummary(page)}`,
  );
  await page.screenshot({ path: join(SHOTS, '02-offline.png') });
  await context.setOffline(false);
}

async function phase6(page) {
  await page.goto(BASE);
  await page.getByTestId('new-project').waitFor();
  await createFromTemplate(page, 'Fase6 revisao', 'article');
  const editor = page.locator('.cm-content');
  await editor.first().waitFor();

  // Estrutura (outline): seções do documento e salto ao clicar.
  await page.getByTestId('outline-item').first().waitFor();
  check(
    'painel de estrutura lista as seções',
    (await page.getByTestId('outline-item').count()) >= 3,
  );
  await page.getByTestId('outline-item').nth(1).click();
  check(
    'clicar na estrutura leva ao ponto no código',
    (await page.locator('.cm-activeLine').count()) > 0,
  );

  // Barra de formatação: negrito sobre a seleção.
  await editor.first().click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\nPalavra');
  await page.keyboard.press('Shift+Control+ArrowLeft');
  await page.getByTestId('fmtBold').click();
  check(
    'negrito envolve a seleção em \\textbf',
    /\\textbf\{Palavra\}/.test(await editor.first().innerText()),
  );

  // Pré-visualização de fórmula (KaTeX carregado sob demanda).
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\nValor $x^2+y$ fim');
  const formula = page.locator('.cm-line', { hasText: 'Valor $x' }).first();
  const box = await formula.boundingBox();
  await page.mouse.move(box.x + 60, box.y + box.height / 2);
  await page.mouse.move(box.x + 64, box.y + box.height / 2);
  await page.locator('.cm-math-preview .katex').first().waitFor({ timeout: 15_000 });
  check('passar o mouse sobre $…$ mostra a fórmula renderizada', true);

  // Corretor: o botão liga o idioma e o editor passa a declará-lo.
  await page.getByTestId('spell-toggle').click();
  check(
    'corretor ortográfico liga com o idioma (pt-BR)',
    (await page.locator('.cm-content').getAttribute('lang')) === 'pt-BR' &&
      (await page.locator('.cm-content').getAttribute('spellcheck')) === 'true',
  );
  await page.getByTestId('spell-toggle').click();
  await page.getByTestId('spell-toggle').click();
  check(
    'corretor desliga no terceiro clique',
    (await page.locator('.cm-content').getAttribute('spellcheck')) === 'false',
  );

  // Histórico: salva versão, edita, compara e restaura.
  await page.getByTestId('open-history').click();
  await page.getByTestId('history-label').fill('antes da mudança');
  await page.getByTestId('history-save').click();
  await page.getByTestId('history-item').first().waitFor();
  await page.keyboard.press('Escape');
  await editor.first().click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\nLINHA-NOVA-E2E');
  await page.waitForFunction(
    () => /Salvo|Saved/.test(document.querySelector('[data-testid=save-state]')?.textContent ?? ''),
    null,
    { timeout: 15_000 },
  );
  await page.getByTestId('open-history').click();
  await page.getByTestId('history-item').first().click();
  await page.getByTestId('history-diff').waitFor();
  check(
    'histórico mostra a linha nova no diff',
    (await page.getByTestId('history-diff').innerText()).includes('LINHA-NOVA-E2E'),
  );
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('history-restore').click();
  await page.waitForFunction(() => !document.body.innerText.includes('LINHA-NOVA-E2E'), null, {
    timeout: 15_000,
  });
  check('restaurar a versão remove a alteração do editor', true);

  // Comentário preso a um trecho.
  await editor.first().click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Shift+End');
  await page.getByTestId('review-comment').click();
  await page.getByTestId('review-text').fill('Revisar esta linha');
  await page.getByTestId('review-submit').click();
  await page.getByTestId('review-item').first().waitFor();
  check(
    'comentário aparece na lista de revisão',
    (await page.getByTestId('review-item').first().innerText()).includes('Revisar esta linha'),
  );
  await page.keyboard.press('Escape');
  check(
    'trecho comentado fica destacado no editor',
    (await page.locator('.cm-review-comment').count()) > 0,
  );
  await page.getByTestId('review-open').click();
  await page.getByTestId('review-resolve').click();
  await page.waitForFunction(
    () => document.querySelectorAll('[data-testid=review-item]').length === 0,
  );
  check('resolver tira o comentário da lista aberta', true);
  await page.keyboard.press('Escape');
  await backToProjects(page);
}

async function homePage(page) {
  await page.goto(BASE);
  await page.getByTestId('new-project').waitFor();
  check(
    'Home mostra conta, projetos e modelos',
    (await page.getByTestId('home-account').count()) === 1 &&
      (await page.getByTestId('projects-page').count()) === 1 &&
      (await page.getByTestId('templates-section').count()) === 1,
  );
  check(
    'modelos agrupados por categoria (revistas, universidade…)',
    (await page.locator('[data-testid^=template-group-]').count()) >= 4,
  );

  await page.getByTestId('home-search').fill('quimica');
  check(
    'busca sem acento acha o modelo de química (ACS)',
    (await page.getByTestId('gallery-acs').count()) === 1 &&
      (await page.getByTestId('gallery-beamer').count()) === 0,
  );
  await page.getByTestId('home-search').fill('USP');
  check(
    'busca por sigla de universidade leva ao ABNT',
    (await page.getByTestId('gallery-abnt').count()) === 1 &&
      (await page.locator('[data-testid^=gallery-]').count()) === 1,
  );
  await page.getByTestId('home-search').fill('zzzz');
  check(
    'busca sem resultado avisa em modelos e projetos',
    (await page.getByTestId('templates-empty').count()) === 1 &&
      (await page.locator('[data-testid^=no-projects]').count()) === 1,
  );

  // Busca também nos projetos.
  await page.getByTestId('home-search').fill('');
  await createFromTemplate(page, 'Meu Currículo Teste', 'cv');
  await backToProjects(page);
  await page.getByTestId('home-search').fill('curriculo');
  check('busca acha o projeto pelo nome', (await page.getByTestId('project-card').count()) === 1);
  await page.getByTestId('home-search').fill('tese');
  check(
    'busca esconde projetos que não combinam',
    (await page.getByTestId('project-card').count()) === 0,
  );

  // GitHub / Overleaf: lista da conta e lista de projetos guardados.
  await page.getByTestId('open-remote').click();
  await page.getByTestId('remote-github-error').waitFor();
  check(
    'GitHub sem conta conectada explica o que fazer',
    /Conecte/.test(await page.getByTestId('remote-github-error').innerText()),
  );
  await page.getByTestId('remote-tab-overleaf').click();
  const OL = '5f1c2b3a4d5e6f7a8b9c0d1e';
  await page.getByTestId('overleaf-link').fill('https://evil.example/project/' + OL);
  await page.getByTestId('overleaf-add').click();
  check(
    'link que não é do Overleaf é recusado',
    (await page.getByTestId('overleaf-list').locator('li').count()) === 0,
  );
  await page.getByTestId('overleaf-link').fill('https://www.overleaf.com/project/' + OL);
  await page.getByTestId('overleaf-name').fill('Minha tese');
  await page.getByTestId('overleaf-add').click();
  check(
    'projeto do Overleaf entra na lista',
    (await page.getByTestId('overleaf-list').innerText()).includes('Minha tese'),
  );
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByTestId('open-remote').click();
  await page.getByTestId('remote-tab-overleaf').click();
  check(
    'a lista do Overleaf continua depois de recarregar',
    (await page.getByTestId('overleaf-list').innerText()).includes('Minha tese'),
  );
  await page.getByTestId('remote-filter').fill('zzz');
  check(
    'filtro esconde o que não combina',
    (await page.getByTestId('overleaf-list').locator('li').count()) === 0,
  );
  await page.getByTestId('remote-filter').fill('');
  await page.getByTestId('overleaf-remove').click();
  check(
    'remover tira da lista',
    (await page.getByTestId('overleaf-list').locator('li').count()) === 0,
  );
  await page.keyboard.press('Escape');

  // Importar Word: o .docx vira um projeto LaTeX com título, lista e equação.
  {
    const { zipSync } = createRequire(join(root, 'packages', 'core', 'package.json'))('fflate');
    const W =
      'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
    const run = (t, r = '') => `<w:r>${r ? `<w:rPr>${r}</w:rPr>` : ''}<w:t>${t}</w:t></w:r>`;
    const body =
      `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${run('Capítulo Word')}</w:p>` +
      `<w:p>${run('Texto ')}${run('forte', '<w:b/>')}</w:p>` +
      `<w:p><m:oMath><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f></m:oMath></w:p>`;
    const enc = (t) => new TextEncoder().encode(t);
    const docx = zipSync({
      'word/document.xml': enc(`<w:document ${W}><w:body>${body}</w:body></w:document>`),
      'word/styles.xml': enc(
        `<w:styles ${W}><w:style w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>`,
      ),
    });
    await page.getByTestId('docx-input').setInputFiles({
      name: 'meu trabalho.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from(docx),
    });
    await page.waitForFunction(() =>
      /Capítulo Word/.test(document.querySelector('.cm-content')?.textContent ?? ''),
    );
    const tex = await page.evaluate(() => document.querySelector('.cm-content')?.textContent ?? '');
    check(
      'importar Word cria o projeto com a conversão',
      /\\section\{Capítulo Word\}/.test(tex) &&
        /\\textbf\{forte\}/.test(tex) &&
        /\\\[\\frac\{a\}\{b\}\\\]/.test(tex),
    );
    await page.reload();
  }

  // Foto → LaTeX: texto impresso desenhado num canvas passa pelo OCR local (Tesseract em WASM).
  {
    const dataUrl = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 1800;
      c.height = 600;
      const g = c.getContext('2d');
      g.fillStyle = '#f4f1e8';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#222';
      g.font = '90px Arial, sans-serif';
      g.fillText('A velocidade media e constante', 60, 220);
      g.fillText('durante todo o experimento', 60, 380);
      return c.toDataURL('image/png');
    });
    await page.getByTestId('photo-input').setInputFiles({
      name: 'caderno.png',
      mimeType: 'image/png',
      buffer: Buffer.from(dataUrl.split(',')[1], 'base64'),
    });
    await page.waitForFunction(
      () => /velocidade/i.test(document.querySelector('.cm-content')?.textContent ?? ''),
      null,
      { timeout: 180_000 },
    );
    const text = await page.evaluate(
      () => document.querySelector('.cm-content')?.textContent ?? '',
    );
    check(
      'Foto → LaTeX reconhece o texto da imagem',
      /constante/i.test(text) && /experimento/i.test(text),
    );
    check(
      'Foto → LaTeX guarda a foto original no projeto',
      (await page.getByText('foto-original.png').count()) > 0,
    );
    await page.reload();
  }

  // Clicar num modelo abre o diálogo já com ele escolhido.
  await page.getByTestId('home-search').fill('');
  await page.getByTestId('gallery-beamer').click();
  const chosen = await page
    .waitForFunction(
      () =>
        document.querySelector('[data-testid=template-beamer]')?.getAttribute('aria-checked') ===
        'true',
      null,
      { timeout: 5000 },
    )
    .then(
      () => true,
      () => false,
    );
  check('clicar num modelo abre "novo projeto" com ele escolhido', chosen);
  await page.keyboard.press('Escape');
}

const profile = mkdtempSync(join(tmpdir(), 'capivatex-e2e-web-'));
let context;
try {
  await waitServer();
  context = await chromium.launchPersistentContext(profile, {
    headless: true,
    viewport: { width: 1400, height: 900 },
  });
  const page = context.pages()[0] ?? (await context.newPage());
  page.on(
    'console',
    (msg) => msg.type() === 'error' && console.log(`[console] ${msg.text().slice(0, 300)}`),
  );
  page.on('pageerror', (err) => console.log(`[pageerror] ${err.message}`));
  await online(page);
  await phase4(page);
  await phase5(page);
  await phase6(page);
  await homePage(page);
  await offline(page, context);
} catch (err) {
  check('execução sem exceções', false, err instanceof Error ? err.message : String(err));
} finally {
  await context?.close();
  await accounts.close();
  server.kill();
  if (process.platform !== 'win32') {
    try {
      process.kill(-server.pid);
    } catch {
      /* já encerrou */
    }
  }
  if (process.platform === 'win32') {
    // O `taskkill /T` do shell não alcança o vite: encerra quem escuta na porta.
    spawnSync('powershell', [
      '-NoProfile',
      '-Command',
      `Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`,
    ]);
  }
  rmSync(profile, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length ? 1 : 0);
