import { describe, expect, test } from 'vitest';
import { MemStore, StoreFs } from './storeFs';
import { TRASH_DAYS, trashDaysLeft } from './types';

describe('lixeira de projetos (web)', () => {
  const setup = async () => {
    const fs = new StoreFs(new MemStore());
    await fs.createProject('Tese', [
      { path: 'main.tex', content: 'oi' },
      { path: 'cap/um.tex', content: 'um' },
    ]);
    return fs;
  };

  test('apagar tira da lista e coloca na lixeira, restaurar traz tudo de volta', async () => {
    const fs = await setup();
    await fs.trashProject('Tese');
    expect(await fs.listProjects()).toEqual([]);
    const trash = await fs.listTrash();
    expect(trash).toHaveLength(1);
    expect(trash[0]!.name).toBe('Tese');
    await fs.restoreProject(trash[0]!.id);
    expect((await fs.listProjects()).map((p) => p.root)).toEqual(['Tese']);
    expect(await fs.readText('Tese', 'cap/um.tex')).toBe('um');
    expect(await fs.listTrash()).toEqual([]);
  });

  test('restaurar com o nome ocupado cria "(restaurado)"', async () => {
    const fs = await setup();
    await fs.trashProject('Tese');
    await fs.createProject('Tese');
    const [item] = await fs.listTrash();
    const back = await fs.restoreProject(item!.id);
    expect(back.name).toBe('Tese (restaurado)');
    expect(await fs.readText(back.root, 'main.tex')).toBe('oi');
  });

  test('apagar de vez remove tudo, e ids inválidos são recusados', async () => {
    const fs = await setup();
    await fs.trashProject('Tese');
    const [item] = await fs.listTrash();
    await fs.purgeTrashed(item!.id);
    expect(await fs.listTrash()).toEqual([]);
    await expect(fs.purgeTrashed('../x')).rejects.toThrow();
    await expect(fs.restoreProject(item!.id)).rejects.toThrow(/lixeira/);
  });

  test('o nome da lixeira não vira projeto nem colide com projetos novos', async () => {
    const fs = await setup();
    await fs.trashProject('Tese');
    expect(await fs.listProjects()).toEqual([]);
    await expect(fs.createProject('.lixeira')).rejects.toThrow(/inválido/);
  });

  test('dias restantes', () => {
    const day = 86_400_000;
    expect(trashDaysLeft(0, 0)).toBe(TRASH_DAYS);
    expect(trashDaysLeft(0, 29 * day + 1)).toBe(1);
    expect(trashDaysLeft(0, 40 * day)).toBe(0);
  });
});
