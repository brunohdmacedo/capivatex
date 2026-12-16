#!/usr/bin/env node
// Texto do Release no GitHub: o que mudou (de docs/changelog.json) e como instalar em cada sistema.
// Uso: node scripts/notas-release.mjs 1.5.0
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const v = process.argv[2] ?? '';
const [maj, min] = v.split('.');
const { entries } = JSON.parse(
  readFileSync(fileURLToPath(new URL('../docs/changelog.json', import.meta.url)), 'utf8'),
);
const entry = entries.find((e) => e.version === `v${v}` || e.version === `v${maj}.${min}`);
if (!entry)
  console.error(
    `::warning::docs/changelog.json não tem a seção v${maj}.${min}: o Release vai sair sem notas.`,
  );

const mudou = entry
  ? `## ${entry.title}\n\n${entry.items.map((i) => `- ${i}`).join('\n')}\n`
  : '_Notas desta versão em docs/changelog.json._\n';
console.log(`${mudou}
## Como instalar

**Windows:** baixe \`CapivaTeX_${v}_x64-setup.exe\` (instalador) ou o \`.msi\`. Como o programa ainda não tem assinatura digital, o SmartScreen pode avisar: *Mais informações → Executar assim mesmo*.

**macOS:** baixe o \`.dmg\` do seu Mac (\`aarch64\` = Apple Silicon M1 a M5; \`x64\` = Intel) e arraste o CapivaTeX para Aplicativos. Como o programa ainda não tem assinatura da Apple, o macOS pode dizer que ele *está danificado*: não está. Rode no Terminal \`xattr -cr /Applications/CapivaTeX.app\` e abra de novo.

**Linux:** baixe o \`.AppImage\` (\`chmod +x\` e execute) ou o \`.deb\` (\`sudo apt install ./arquivo.deb\`).

**Web:** https://brunohdmacedo.tech/capivatex

Histórico completo: https://brunohdmacedo.tech/capivatex/novidades.html · Código livre sob AGPL-3.0, sem telemetria.`);
