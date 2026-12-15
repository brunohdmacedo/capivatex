// Gera packages/ui/src/data/changelog.ts a partir de docs/changelog.json (fonte única).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(resolve(root, 'docs/changelog.json'), 'utf8'));
const out = resolve(root, 'packages/ui/src/data/changelog.ts');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(
  out,
  `// GERADO por scripts/sync-changelog.mjs a partir de docs/changelog.json. Não edite à mão.
export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  scope: ('app' | 'site')[];
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = ${JSON.stringify(data.entries, null, 2)};
`,
);
console.log(`changelog: ${data.entries.length} entradas`);
