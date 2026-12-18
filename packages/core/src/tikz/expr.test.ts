import { describe, expect, test } from 'vitest';
import { compileExpr, continuousSegments, tryCompile } from './expr';

const at = (s: string, x: number) => compileExpr(s).eval({ x });

describe('compileExpr', () => {
  test('lê a notação do papel: 2x+1, potências e multiplicação implícita', () => {
    expect(at('2x+1', 3)).toBe(7);
    expect(at('x^2 - 3x', 4)).toBe(4);
    expect(at('2(x+1)', 2)).toBe(6);
    expect(at('-x^2', 3)).toBe(-9);
    expect(at('1,5x', 2)).toBe(3);
  });

  test('funções em português e inglês, pi e e', () => {
    expect(at('sen(x)', Math.PI / 2)).toBeCloseTo(1);
    expect(at('sin(x)', 0)).toBe(0);
    expect(at('cos(pi)', 0)).toBeCloseTo(-1);
    expect(at('e^x', 1)).toBeCloseTo(Math.E);
    expect(at('raiz(x)', 9)).toBe(3);
    expect(at('2 sen x', Math.PI / 2)).toBeCloseTo(2);
  });

  test('gera pgfmath com ângulos em radianos', () => {
    expect(compileExpr('sen(x)').pgf()).toBe('sin((\\x) r)');
    expect(compileExpr('x^2+1').pgf()).toBe('((\\x^2)+1)');
    expect(compileExpr('arctg(x)').pgf()).toBe('rad(atan(\\x))');
  });

  test('mensagens de erro claras', () => {
    expect(tryCompile('2x+')).toMatchObject({ ok: false });
    expect(tryCompile('foo(x)')).toMatchObject({ ok: false });
    expect(tryCompile('(x')).toMatchObject({ ok: false });
    expect(tryCompile('')).toMatchObject({ ok: false });
    expect(tryCompile('x $ 2')).toMatchObject({ ok: false });
  });

  test('theta vira t nas variáveis polares', () => {
    expect(compileExpr('1+cos(theta)', ['t']).eval({ t: 0 })).toBeCloseTo(2);
  });
});

describe('continuousSegments', () => {
  test('função contínua dá um trecho só', () => {
    expect(continuousSegments((x) => x * x, -2, 2)).toEqual([[-2, 2]]);
  });
  test('tan(x) é cortada nos polos', () => {
    const segs = continuousSegments(Math.tan, -4, 4);
    expect(segs.length).toBeGreaterThanOrEqual(3);
    for (const [a, b] of segs) expect(b).toBeGreaterThan(a);
  });
  test('1/x é cortada em zero', () => {
    const segs = continuousSegments((x) => 1 / x, -2, 2);
    expect(segs.length).toBe(2);
  });
});
