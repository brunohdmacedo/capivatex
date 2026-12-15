import { describe, expect, test } from 'vitest';
import { createSerial } from './serial';

describe('createSerial', () => {
  test('runs tasks one after another, even when an earlier one fails', async () => {
    const serial = createSerial();
    const order: string[] = [];
    const slow = serial(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push('slow');
      throw new Error('x');
    });
    const fast = serial(async () => {
      order.push('fast');
      return 1;
    });
    await expect(slow).rejects.toThrow('x');
    await expect(fast).resolves.toBe(1);
    expect(order).toEqual(['slow', 'fast']);
  });
});
