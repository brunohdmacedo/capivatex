/**
 * Fila de operações assíncronas: cada tarefa começa só depois que a anterior termina
 * (com sucesso ou erro). Usada para que salvamento, renomeação e exclusão nunca se cruzem.
 */
export function createSerial() {
  let tail: Promise<unknown> = Promise.resolve();
  return function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = tail.then(task, task);
    tail = run.catch(() => undefined);
    return run;
  };
}

export type Serial = ReturnType<typeof createSerial>;
