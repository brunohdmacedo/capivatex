#!/usr/bin/env node
// E2E do app desktop REAL (Windows): inicia o executável do Tauri com depuração remota
// do WebView2 e dirige a interface com Playwright via CDP.
// Pré-requisito: pnpm --filter capivatex-desktop tauri build --debug --no-bundle
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { chromium } from 'playwright';

const CDP_PORT = 9223;
const COMPILE_TIMEOUT = 8 * 60_000; // 1ª compilação do Tectonic baixa pacotes
const EXE = new URL('../apps/desktop/src-tauri/target/debug/capivatex.exe', import.meta.url);
const SHOTS = new URL('../test-results/e2e-desktop/', import.meta.url);
mkdirSync(SHOTS, { recursive: true });

const projectsDir = mkdtempSync(join(tmpdir(), 'capivatex-e2e-'));
const app = spawn(EXE.pathname.replace(/^\/([A-Za-z]:)/, '$1'), [], {
  env: {
    ...process.env,
    CAPIVATEX_PROJECTS_DIR: projectsDir,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP_PORT}`,
  },
  stdio: 'inherit',
});

const results = [];
const check = (name, ok, detail = '', skipped = false) => {
  results.push({ name, ok, skipped });
  console.log(`${skipped ? 'SKIP' : ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error('Não foi possível conectar ao WebView2');
}

async function waitCompile(page, label) {
  const started = Date.now();
  await page
    .getByTestId('compile')
    .filter({ hasNotText: /Compilando|Compiling/ })
    .waitFor({ timeout: 10_000 })
    .catch(() => {});
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="compile"]')?.hasAttribute('disabled'),
    null,
    { timeout: COMPILE_TIMEOUT },
  );
  return `${label}: ${((Date.now() - started) / 1000).toFixed(1)}s`;
}

const activeLine = async (page) =>
  Number((await page.locator('.cm-lineNumbers .cm-activeLineGutter').innerText()).trim());

const noErrors = async (page) =>
  (await page.getByTestId('compile-ok').isVisible()) &&
  (await page.getByTestId('toggle-logs').innerText()).trim().startsWith('0');

async function backToProjects(page) {
  await page.getByRole('button', { name: /Voltar aos projetos|Back to projects/ }).click();
  await page.getByTestId('new-project').waitFor();
}

/** Fase 2: modelos, SyncTeX, gerenciador de arquivos, ZIP e pacotes. */
async function phase2(page) {
  await page.getByTestId('engine-select').selectOption('tectonic');
  await backToProjects(page);

  // Modelo IEEE
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name').fill('IEEE E2E');
  await page.getByTestId('template-ieee').click();
  await page.getByTestId('create-project').click();
  await page.getByTestId('code-editor').waitFor();
  await page.waitForTimeout(500);
  const tIeee = await waitCompile(page, 'ieee');
  check('modelo IEEE é criado e compila sem erros', await noErrors(page), tIeee);
  const dir = join(projectsDir, 'IEEE E2E');

  // SyncTeX: código → PDF
  await page.locator('.cm-line', { hasText: 'Write your introduction here' }).click();
  const sourceLine = await activeLine(page);
  await page.getByTestId('sync-to-pdf').click();
  const mark = page.getByTestId('synctex-mark').first();
  await mark.waitFor({ timeout: 5000 });
  const box = await mark.boundingBox();
  check('SyncTeX código → PDF destaca o trecho', !!box && box.width > 20, `linha ${sourceLine}`);
  await page.screenshot({ path: new URL('03-synctex.png', SHOTS).pathname.slice(1) });

  // SyncTeX: PDF → código (duplo clique no trecho destacado)
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(300);
  const back = await activeLine(page);
  check('SyncTeX PDF → código volta à mesma linha', back === sourceLine, `linha ${back}`);

  // Gerenciador de arquivos (disco real)
  await page.getByTestId('tree-new-file').click();
  await page.getByTestId('tree-name-input').fill('secao.tex');
  await page.keyboard.press('Enter');
  await page.getByTestId('file-secao.tex').waitFor();
  check('novo arquivo é criado no disco', existsSync(join(dir, 'secao.tex')));
  await page.getByTestId('tree-new-folder').click();
  await page.getByTestId('tree-name-input').fill('figs');
  await page.keyboard.press('Enter');
  await page.getByTestId('dir-figs').waitFor();
  await page.getByTestId('upload-input').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  });
  await page.getByTestId('file-logo.png').waitFor();
  check('upload grava o arquivo no projeto', existsSync(join(dir, 'logo.png')));
  await page.getByTestId('file-logo.png').dragTo(page.getByTestId('dir-figs'));
  await page
    .getByTestId('file-figs/logo.png')
    .waitFor({ timeout: 5000 })
    .catch(() => {});
  check('arrastar e soltar move para a pasta', existsSync(join(dir, 'figs', 'logo.png')));
  await page.getByTestId('menu-secao.tex').click();
  await page.getByTestId('menu-rename').click();
  await page.getByTestId('tree-name-input').fill('metodologia.tex');
  await page.keyboard.press('Enter');
  await page.getByTestId('file-metodologia.tex').waitFor();
  check(
    'renomear arquivo',
    existsSync(join(dir, 'metodologia.tex')) && !existsSync(join(dir, 'secao.tex')),
  );
  await page.getByTestId('menu-metodologia.tex').click();
  await page.getByTestId('menu-delete').click();
  await page.getByTestId('confirm-delete').click();
  await page.getByTestId('file-metodologia.tex').waitFor({ state: 'detached' });
  check('excluir envia para a lixeira', !existsSync(join(dir, 'metodologia.tex')));

  // Fase 4: Git no disco real (isomorphic-git sobre os comandos raw_* do Rust).
  await page.getByTestId('open-git').click();
  await page.getByTestId('git-init').click();
  await page.getByTestId('git-name').fill('E2E');
  await page.getByTestId('git-email').fill('e2e@example.invalid');
  await page.getByTestId('git-message').fill('Primeira versão');
  await page.getByTestId('git-commit').click();
  await page.getByTestId('git-history').getByText('Primeira versão').waitFor();
  const gitOut = (...args) =>
    execFileSync('git', ['-C', dir, '-c', 'safe.directory=*', ...args], {
      encoding: 'utf8',
    }).trim();
  const tracked = gitOut('ls-files').split('\n');
  check(
    'Git: o git do sistema lê o commit feito pelo app',
    gitOut('log', '--format=%s', '-1') === 'Primeira versão' && tracked.includes('main.tex'),
    tracked.join(' '),
  );
  check(
    'Git: .capivatex fica fora do repositório e a árvore está limpa',
    !tracked.some((f) => f.startsWith('.capivatex')) && gitOut('status', '--porcelain') === '',
    gitOut('status', '--porcelain'),
  );
  await page.keyboard.press('Escape');

  // Exportar ZIP pelo diálogo nativo não é automatizável; o conteúdo é coberto pelos testes unitários.

  // Gerenciador de pacotes (MiKTeX) — desliga a instalação automática para o próximo teste
  await page.getByTestId('open-packages').click();
  const search = page.getByTestId('package-search');
  const hasManager = await search.waitFor({ timeout: 60_000 }).then(
    () => true,
    () => false,
  );
  if (hasManager) {
    await search.fill('tikz-cd');
    await page.getByTestId('package-tikz-cd').waitFor();
    check('gerenciador de pacotes lista os pacotes da distribuição', true);
    await page.getByRole('checkbox', { name: /automaticamente|automatically/ }).uncheck();
  } else {
    check('gerenciador de pacotes', false, 'sem MiKTeX/TeX Live', true);
  }
  await page.keyboard.press('Escape');

  // Importar Word (.docx): o conversor roda no app e o projeto é gravado em disco pelo Rust.
  await backToProjects(page);
  {
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const docx = zipSync({
      'word/document.xml': strToU8(
        `<w:document ${W}><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Do Word</w:t></w:r></w:p><w:p><w:r><w:t>Texto convertido.</w:t></w:r></w:p></w:body></w:document>`,
      ),
      'word/styles.xml': strToU8(
        `<w:styles ${W}><w:style w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>`,
      ),
    });
    await page.getByTestId('docx-input').setInputFiles({
      name: 'Trabalho Word.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from(docx),
    });
    await page.getByTestId('code-editor').waitFor();
    const tex = join(projectsDir, 'Trabalho Word', 'main.tex');
    check(
      'importar Word grava o projeto LaTeX em disco',
      existsSync(tex) && /\\section\{Do Word\}/.test(readFileSync(tex, 'utf8')),
    );
  }

  // Foto → LaTeX: OCR local (Tesseract em WASM dentro do WebView).
  await backToProjects(page);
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
      name: 'Caderno Foto.png',
      mimeType: 'image/png',
      buffer: Buffer.from(dataUrl.split(',')[1], 'base64'),
    });
    await page.getByTestId('code-editor').waitFor({ timeout: 180_000 });
    const dir = join(projectsDir, 'Caderno Foto');
    const tex = existsSync(join(dir, 'main.tex'))
      ? readFileSync(join(dir, 'main.tex'), 'utf8')
      : '';
    check(
      'Foto → LaTeX reconhece o texto e guarda a foto no disco',
      /velocidade/i.test(tex) &&
        /experimento/i.test(tex) &&
        existsSync(join(dir, 'foto-original.png')),
    );
  }

  // Importar ZIP (estilo Overleaf: tudo dentro de uma pasta)
  await backToProjects(page);
  const zip = zipSync({
    overleaf: {}, // entrada explícita da pasta (zip -r, Finder, 7-Zip)
    'overleaf/main.tex': strToU8(
      '\\documentclass{article}\n\\usepackage{tikz-cd}\n\\begin{document}\nImportado: \\input{cap}\n\\begin{tikzcd} A \\arrow[r] & B \\end{tikzcd}\n\\end{document}\n',
    ),
    'overleaf/cap.tex': strToU8('capítulo'),
    '__MACOSX/overleaf/._main.tex': strToU8(''),
  });
  await page.getByTestId('zip-input').setInputFiles({
    name: 'Overleaf Export.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zip),
  });
  await page.getByTestId('code-editor').waitFor();
  await page.waitForTimeout(500);
  const tZip = await waitCompile(page, 'zip');
  const zipDir = join(projectsDir, 'Overleaf Export');
  check(
    'importar ZIP cria o projeto (sem pasta extra) e compila',
    existsSync(join(zipDir, 'cap.tex')) &&
      !existsSync(join(zipDir, '__MACOSX')) &&
      (await noErrors(page)),
    tZip,
  );

  // Pacote faltante com pdfLaTeX e instalação automática desligada → botão "Instalar pacote"
  if (hasManager) {
    await page.getByTestId('engine-select').selectOption('pdflatex');
    await page.getByTestId('compile').click();
    await waitCompile(page, 'faltante');
    const install = page.getByTestId('install-missing');
    const shown = await install.waitFor({ timeout: 10_000 }).then(
      () => true,
      () => false,
    );
    check('pacote faltante oferece "Instalar pacote" (sem instalar sozinho)', shown);
    await page.screenshot({ path: new URL('04-pacote-faltante.png', SHOTS).pathname.slice(1) });
    await page.getByTestId('engine-select').selectOption('tectonic');
  }
}

let browser;
try {
  browser = await connect();
  const page = browser.contexts()[0].pages()[0];
  await page.waitForSelector('text=CapivaTeX');
  check('app abre na tela de projetos', await page.getByTestId('new-project').isVisible());

  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name').fill('Exemplo E2E');
  await page.getByTestId('create-project').click();
  await page.getByTestId('code-editor').waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll('[data-testid="engine-select"] option').length > 0,
  );
  const engines = await page
    .getByTestId('engine-select')
    .locator('option:not([disabled])')
    .allTextContents();
  check(
    'cria projeto e abre main.tex no editor',
    await page
      .locator('.cm-content')
      .innerText()
      .then((t) => t.includes('\\documentclass')),
  );

  // 1) Tectonic embarcado (autocompilação ao abrir o projeto)
  await page.waitForTimeout(500);
  const t1 = await waitCompile(page, 'tectonic');
  await page
    .getByTestId('pdf-pages')
    .filter({ hasText: /\d+ \/ \d+/ })
    .waitFor({ timeout: 30_000 });
  check(
    'Tectonic compila exemplo com pacotes externos e mostra o PDF',
    true,
    `${t1}, páginas ${await page.getByTestId('pdf-pages').innerText()}`,
  );
  check(
    'sem erros no log',
    (await page.getByTestId('toggle-logs').innerText()).trim().startsWith('0'),
  );
  await page.screenshot({ path: new URL('01-tectonic.png', SHOTS).pathname.slice(1) });

  // 2) Motores do sistema (MiKTeX/TeX Live) via latexmk
  for (const engine of ['pdflatex', 'xelatex', 'lualatex']) {
    const option = page.getByTestId('engine-select').locator(`option[value="${engine}"]`);
    if (await option.isDisabled()) {
      check(`${engine} disponível`, false, 'não instalado', true);
      continue;
    }
    await page.getByTestId('engine-select').selectOption(engine);
    await page.getByTestId('compile').click();
    const t = await waitCompile(page, engine);
    const errors = (await page.getByTestId('toggle-logs').innerText()).trim();
    const ok = await page.getByTestId('compile-ok').isVisible();
    check(`${engine} compila o exemplo (PDF novo, sem erros)`, ok && errors.startsWith('0'), t);
  }

  // 2a) Segurança: um latexmkrc do projeto (código Perl) não pode ser executado
  const projectDir = join(projectsDir, 'Exemplo E2E');
  const marker = join(projectDir, 'PWNED.txt');
  writeFileSync(join(projectDir, 'latexmkrc'), "open(my $f, '>', 'PWNED.txt'); close($f);\n");
  await page.getByTestId('engine-select').selectOption('pdflatex');
  await page.getByTestId('compile').click();
  await waitCompile(page, 'latexmkrc');
  check('latexmkrc malicioso do projeto NÃO é executado', !existsSync(marker));
  await page.getByTestId('engine-select').selectOption('lualatex');

  // 2b) Recompilar sem mudanças deve recompilar de verdade (latexmk -g)
  await page.getByTestId('compile').click();
  const tAgain = await waitCompile(page, 'recompilar sem mudanças');
  check(
    'recompilar sem mudanças gera PDF novo',
    await page.getByTestId('compile-ok').isVisible(),
    tAgain,
  );

  // 3) Erro proposital: log clicável leva à linha
  await page.getByTestId('engine-select').selectOption('tectonic');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await page.keyboard.type('\n\\comandoinexistente');
  await page.keyboard.press('Control+Enter');
  await waitCompile(page, 'erro');
  const errorEntry = page.getByTestId('log-entry-error').first();
  await errorEntry.waitFor({ timeout: 30_000 });
  const entryText = await errorEntry.innerText();
  check(
    'erro aparece no log com arquivo:linha',
    /main\.tex:\d+/.test(entryText),
    entryText.replace(/\s+/g, ' '),
  );
  await errorEntry.click();
  const activeLine = await page.locator('.cm-lineNumbers .cm-activeLineGutter').innerText();
  check(
    'clicar no erro move o cursor para a linha',
    entryText.includes(`main.tex:${activeLine.trim()}`),
    `linha ativa ${activeLine.trim()}`,
  );
  await page.screenshot({ path: new URL('02-erro.png', SHOTS).pathname.slice(1) });
  check('motores detectados', engines.length > 0, engines.join(', '));

  await phase2(page);
} catch (err) {
  check('execução do E2E', false, err instanceof Error ? err.message : String(err));
} finally {
  // Não deixa as preferências do usuário alteradas pelo teste.
  await browser
    ?.contexts()[0]
    .pages()[0]
    ?.evaluate(() => {
      const raw = localStorage.getItem('capivatex.settings.v1');
      if (raw)
        localStorage.setItem(
          'capivatex.settings.v1',
          JSON.stringify({ ...JSON.parse(raw), autoInstall: true, engine: 'tectonic' }),
        );
    })
    .catch(() => {});
  await browser?.close().catch(() => {});
  app.kill();
  rmSync(projectsDir, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok && !r.skipped);
console.log(`\n${results.length - failed.length}/${results.length} verificações OK`);
process.exit(failed.length ? 1 : 0);
