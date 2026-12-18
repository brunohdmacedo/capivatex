import { useEffect, useRef } from 'react';

/** Fundo da página inicial: o mesmo do site (chuva de LaTeX e símbolos de física). */
const TOKENS = [
  '\\nabla',
  '\\hbar',
  '\\psi',
  '\\partial',
  '\\int',
  '\\sum',
  '\\frac{a}{b}',
  '\\begin{equation}',
  '\\end{equation}',
  '\\mathbf{E}',
  '\\lambda',
  '\\omega',
  '\\Delta',
  '\\theta',
  '\\alpha',
  'e^{i\\pi}',
  '\\sqrt{x}',
  '\\usepackage{amsmath}',
  '\\documentclass',
  '\\cite{ref}',
  '\\label{eq}',
  'E=mc^2',
  '\\Omega',
  '\\mu_0',
  '\\infty',
  '\\otimes',
  '\\langle',
  '\\rangle',
  'ħ',
  '∇',
  '∂',
  '∫',
  'Σ',
  'ψ',
  'λ',
  'ω',
  'Δ',
  '∞',
  '⟨ ⟩',
  'π',
];

type Hue = 'a' | 'b' | 'c';
const COLOR: Record<Hue, string> = { a: '94,234,212', b: '251,191,36', c: '129,140,248' };
const FONT_SIZE = 15;
const COLUMN_GAP = 38;
const MAX_DPR = 2;
const SITE_BG = '#070b14';

interface Column {
  x: number;
  y: number;
  v: number;
  t: string;
  a: number;
  hue: Hue;
}

const pick = (): string => TOKENS[Math.floor(Math.random() * TOKENS.length)] ?? '\\psi';
const speed = (): number => 0.35 + Math.random() * 0.9;

function makeColumns(width: number, height: number): Column[] {
  const n = Math.ceil(width / COLUMN_GAP);
  return Array.from({ length: n }, (_, i) => ({
    x: i * COLUMN_GAP + 6,
    y: Math.random() * -height,
    v: speed(),
    t: pick(),
    a: 0.05 + Math.random() * 0.14,
    hue: Math.random() < 0.2 ? 'b' : Math.random() < 0.5 ? 'a' : 'c',
  }));
}

export function HomeBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let cols: Column[] = [];
    let wave = 0;
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = makeColumns(width, height);
    };

    const frame = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.font = `${FONT_SIZE}px "Cascadia Code",Consolas,monospace`;
      for (const c of cols) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = `rgba(${COLOR[c.hue]},${c.a})`;
        ctx.fillText(c.t, 0, 0);
        ctx.restore();
        if (!reduce) {
          c.y += c.v;
          if (c.y - c.t.length * FONT_SIZE > height) {
            c.y = -20;
            c.t = pick();
            c.v = speed();
          }
        }
      }
      // Interferência de ondas, discreta, no rodapé.
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        for (let x = 0; x <= width; x += 6) {
          const y =
            height -
            70 -
            k * 16 +
            Math.sin(x / 90 + wave + k) * 14 +
            Math.sin(x / 37 - wave * 1.7) * 6;
          if (x) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.strokeStyle = `rgba(${k === 1 ? COLOR.b : COLOR.a},${0.1 - k * 0.02})`;
        ctx.stroke();
      }
      if (!reduce) {
        wave += 0.012;
        raf = requestAnimationFrame(frame);
      }
    };

    const start = () => {
      cancelAnimationFrame(raf);
      frame();
    };
    const onVisibility = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else if (!reduce) start();
    };

    resize();
    start();
    const observer = new ResizeObserver(() => {
      resize();
      if (reduce) frame();
    });
    observer.observe(canvas);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      data-testid="home-background"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      style={{
        background: `radial-gradient(1200px 700px at 50% 20%, rgba(94,234,212,0.10), transparent 60%), radial-gradient(900px 600px at 85% 10%, rgba(129,140,248,0.12), transparent 60%), ${SITE_BG}`,
      }}
    >
      <canvas ref={ref} className="size-full" />
    </div>
  );
}
