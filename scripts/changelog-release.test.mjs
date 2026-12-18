import { describe, expect, test } from 'vitest';
import { applyRelease, commitsToItems } from './changelog-release.mjs';

const base = () => ({
  project: 'CapivaTeX',
  entries: [
    { version: 'v1.6', date: '2026-12-16', title: 'Novo', scope: ['app'], items: ['a'] },
    { version: 'v1.5', date: '2026-12-15', title: 'Velho', scope: ['app'], items: ['b'] },
  ],
});

describe('commitsToItems', () => {
  test('mantém feat, fix e perf; ignora o resto e o commit de versão', () => {
    const items = commitsToItems([
      'feat: sugestoes no editor',
      'fix(ui): botao quebrado',
      'ci: ajuste',
      'chore: versão 1.6.0',
      'perf: indice mais rapido',
      'texto solto',
    ]);
    expect(items).toEqual([
      'Novidade: Sugestoes no editor',
      'Correção: Botao quebrado',
      'Desempenho: Indice mais rapido',
    ]);
  });
});

describe('applyRelease', () => {
  test('seção escrita à mão vira o número exato do release, com a data de hoje', () => {
    const out = applyRelease(base(), '1.6.0', { date: '2026-12-20' });
    expect(out.entries.map((e) => e.version)).toEqual(['v1.6.0', 'v1.5']);
    expect(out.entries[0]).toMatchObject({ date: '2026-12-20', title: 'Novo', items: ['a'] });
  });

  test('versão que já existe não muda nada', () => {
    const data = applyRelease(base(), '1.6.0', { date: 'x' });
    expect(applyRelease(data, '1.6.0', { date: 'y' })).toBe(data);
  });

  test('sem seção, cria a entrada pelos commits, no topo', () => {
    const out = applyRelease(base(), '1.7.0', {
      date: '2026-12-21',
      subjects: ['feat: modo escuro', 'docs: guia'],
    });
    expect(out.entries[0]).toEqual({
      version: 'v1.7.0',
      date: '2026-12-21',
      title: 'Versão 1.7.0',
      scope: ['app', 'site'],
      items: ['Novidade: Modo escuro'],
    });
    expect(out.entries).toHaveLength(3);
  });

  test('sem commits úteis, usa uma linha genérica', () => {
    const out = applyRelease(base(), '1.7.1', { date: 'd', subjects: ['ci: x'] });
    expect(out.entries[0]?.items).toEqual(['Ajustes internos e correções.']);
  });

  test('não altera o objeto original', () => {
    const data = base();
    applyRelease(data, '1.6.0', { date: 'd' });
    expect(data.entries[0]?.version).toBe('v1.6');
  });
});
