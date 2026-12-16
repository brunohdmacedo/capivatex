#!/usr/bin/env node
// Mantém docs/changelog.json em dia a cada release: a entrada da versão publicada passa a ter o
// MESMO número do Release do GitHub (vX.Y.Z). Uso: node scripts/changelog-release.mjs 1.6.0
//   - já existe "vX.Y.Z": não muda nada;
//   - existe uma seção escrita à mão "vX.Y": ela vira "vX.Y.Z" (e ganha a data de hoje);
//   - senão: cria a entrada a partir dos commits desde o release anterior (feat, fix, perf).
// Depois de rodar, `pnpm sync:changelog` copia o resultado para o app.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TYPES = { feat: 'Novidade', fix: 'Correção', perf: 'Desempenho' };

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Assuntos de commit (convencionais) → linhas do changelog. */
export function commitsToItems(subjects) {
  const items = [];
  for (const subject of subjects) {
    const m = /^(\w+)(?:\([^)]*\))?!?:\s*(.+)$/.exec(subject.trim());
    const label = m && TYPES[m[1]];
    if (label && !/^versão\s/i.test(m[2])) items.push(`${label}: ${capitalize(m[2])}`);
  }
  return items;
}

/** Devolve o changelog com a entrada de `version` (sem mexer no original). */
export function applyRelease(data, version, { date, subjects = [] }) {
  const entries = data.entries;
  const tag = `v${version}`;
  if (entries.some((e) => e.version === tag)) return data;
  const [major, minor] = version.split('.');
  const draft = entries.find((e) => e.version === `v${major}.${minor}`);
  if (draft) {
    return {
      ...data,
      entries: entries.map((e) => (e === draft ? { ...e, version: tag, date } : e)),
    };
  }
  const items = commitsToItems(subjects);
  const entry = {
    version: tag,
    date,
    title: `Versão ${version}`,
    scope: subjects.some((s) => /^docs(\(|:)/.test(s)) ? ['app', 'site'] : ['app'],
    items: items.length ? items : ['Ajustes internos e correções.'],
  };
  return { ...data, entries: [entry, ...entries] };
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

function subjectsSinceLastRelease(version) {
  const tags = git('tag', '--list', 'v*', '--sort=-v:refname')
    .split('\n')
    .filter((t) => t && t !== `v${version}`);
  const range = tags[0] ? [`${tags[0]}..HEAD`] : [];
  return git('log', '--no-merges', '--format=%s', ...range)
    .split('\n')
    .filter(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const version = process.argv[2] ?? '';
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    console.log(`changelog: versão "${version}" não é X.Y.Z; changelog mantido.`);
    process.exit(0);
  }
  const file = fileURLToPath(new URL('../docs/changelog.json', import.meta.url));
  const data = JSON.parse(readFileSync(file, 'utf8'));
  let subjects = [];
  try {
    subjects = subjectsSinceLastRelease(version);
  } catch {
    /* sem histórico git: a entrada sai genérica */
  }
  const next = applyRelease(data, version, {
    date: new Date().toISOString().slice(0, 10),
    subjects,
  });
  if (next === data) console.log(`changelog: v${version} já existe.`);
  else {
    writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`changelog: entrada v${version} atualizada.`);
  }
}
