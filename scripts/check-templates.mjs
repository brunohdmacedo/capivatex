// Compila cada modelo de packages/templates/files com o Tectonic embarcado e,
// se houver, com pdfLaTeX (latexmk) do sistema. Falha se algum não gerar PDF sem erros.
// Uso: node scripts/check-templates.mjs [id...]
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const filesDir = join(root, 'packages/templates/files');
const binDir = join(root, 'apps/desktop/src-tauri/binaries');
const tectonic = readdirSync(binDir).find((f) => f.startsWith('tectonic-'));
const ids = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(filesDir);

const hasLatexmk = spawnSync('latexmk', ['-v'], { shell: false }).status === 0;
const engines = [
  {
    name: 'tectonic',
    run: (dir) =>
      spawnSync(
        join(binDir, tectonic),
        ['-X', 'compile', 'main.tex', '--untrusted', '--keep-logs'],
        {
          cwd: dir,
          encoding: 'utf8',
        },
      ),
  },
  ...(hasLatexmk
    ? [
        {
          name: 'pdflatex',
          run: (dir) =>
            spawnSync(
              'latexmk',
              ['-pdf', '-norc', '-f', '-interaction=nonstopmode', '-file-line-error', 'main.tex'],
              { cwd: dir, encoding: 'utf8' },
            ),
        },
      ]
    : []),
];

let failures = 0;
for (const id of ids) {
  for (const engine of engines) {
    const dir = mkdtempSync(join(tmpdir(), `tf-tpl-${id}-`));
    cpSync(join(filesDir, id), dir, { recursive: true });
    const t0 = Date.now();
    const res = engine.run(dir);
    const log = existsSync(join(dir, 'main.log'))
      ? readFileSync(join(dir, 'main.log'), 'latin1')
      : '';
    const errors = [...log.matchAll(/^(?:! |.*:\d+: )(.*)$/gm)].map((m) => m[1]);
    const undefinedRefs = /There were undefined (?:references|citations)/.test(log);
    const ok = existsSync(join(dir, 'main.pdf')) && errors.length === 0 && !undefinedRefs;
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${id.padEnd(8)} ${engine.name.padEnd(9)} ${secs}s`);
    if (!ok) {
      failures++;
      console.log(
        errors
          .slice(0, 5)
          .map((e) => `      ${e}`)
          .join('\n') || `      ${undefinedRefs ? 'referências indefinidas' : ''}`,
      );
      console.log(
        (res.stderr || '')
          .split('\n')
          .filter((l) => /error/i.test(l))
          .slice(0, 5)
          .join('\n'),
      );
    }
    rmSync(dir, { recursive: true, force: true });
  }
}
console.log(failures ? `\n${failures} falha(s)` : '\nTodos os modelos compilam.');
process.exit(failures ? 1 : 0);
