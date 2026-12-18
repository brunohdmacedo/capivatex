import { useMemo } from 'react';
import {
  COLORS,
  PIECES,
  shapeError,
  stripId,
  type PieceCategory,
  type Shape,
  type ShapeData,
} from 'capivatex-core';
import { useTikzT, type TikzStrings } from './strings';

const FIELD =
  'w-full min-w-0 rounded-md border border-border bg-background px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-primary/40';

type Update = (fn: (s: ShapeData) => ShapeData) => void;

/** Troca `path` ("at.x") por `value`, sem mexer no original. */
function setPath(obj: unknown, path: string[], value: unknown): unknown {
  const [head, ...rest] = path;
  const base = obj as Record<string, unknown>;
  return { ...base, [head!]: rest.length ? setPath(base[head!], rest, value) : value };
}
const getPath = (obj: unknown, path: string[]): unknown =>
  path.reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5 text-xs text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

function Num({
  s,
  path,
  label,
  up,
  step = 0.1,
}: {
  s: ShapeData;
  path: string;
  label: string;
  up: Update;
  step?: number;
}) {
  const p = path.split('.');
  return (
    <Field label={label}>
      <input
        type="number"
        step={step}
        className={FIELD}
        value={Number(getPath(s, p))}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          if (Number.isFinite(v)) up((x) => setPath(x, p, v) as ShapeData);
        }}
      />
    </Field>
  );
}
function Txt({
  s,
  path,
  label,
  up,
  hint,
}: {
  s: ShapeData;
  path: string;
  label: string;
  up: Update;
  hint?: string;
}) {
  const p = path.split('.');
  return (
    <Field label={label}>
      <input
        className={`${FIELD} font-mono`}
        value={String(getPath(s, p) ?? '')}
        placeholder={hint}
        onChange={(e) => up((x) => setPath(x, p, e.target.value) as ShapeData)}
      />
    </Field>
  );
}
function Sel({
  s,
  path,
  label,
  up,
  options,
}: {
  s: ShapeData;
  path: string;
  label: string;
  up: Update;
  options: [string, string][];
}) {
  const p = path.split('.');
  return (
    <Field label={label}>
      <select
        className={FIELD}
        value={String(getPath(s, p))}
        onChange={(e) => up((x) => setPath(x, p, e.target.value) as ShapeData)}
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  );
}
function Check({ s, path, label, up }: { s: ShapeData; path: string; label: string; up: Update }) {
  const p = path.split('.');
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={Boolean(getPath(s, p))}
        onChange={(e) => up((x) => setPath(x, p, e.target.checked) as ShapeData)}
      />
      {label}
    </label>
  );
}
function Swatches({ s, up, label }: { s: ShapeData; up: Update; label: string }) {
  const current = (s as { color?: string }).color;
  return (
    <Field label={label}>
      <div className="flex flex-wrap gap-1.5">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={c}
            aria-pressed={current === c}
            onClick={() => up((x) => setPath(x, ['color'], c) as ShapeData)}
            className={`size-6 rounded-full border-2 ${current === c ? 'border-primary' : 'border-border'}`}
            style={{ background: CSS[c] }}
          />
        ))}
      </div>
    </Field>
  );
}
const CSS: Record<string, string> = {
  black: '#111',
  red: '#dc2626',
  blue: '#2563eb',
  'green!50!black': '#15803d',
  orange: '#ea580c',
  gray: '#9ca3af',
};

const pairs = (...items: [string, string][]): [string, string][] => items;

function Fields({ s, up, t }: { s: ShapeData; up: Update; t: TikzStrings }) {
  const o = t.opt;
  const common = { s, up };
  switch (s.kind) {
    case 'point':
      return (
        <>
          <Num {...common} path="at.x" label="x" />
          <Num {...common} path="at.y" label="y" />
          <Txt {...common} path="label" label={t.label} hint="$A$" />
        </>
      );
    case 'line':
      return (
        <>
          <Num {...common} path="from.x" label="x₁" />
          <Num {...common} path="from.y" label="y₁" />
          <Num {...common} path="to.x" label="x₂" />
          <Num {...common} path="to.y" label="y₂" />
          <Sel
            {...common}
            path="arrow"
            label={t.arrowKind}
            options={pairs(['none', o.none], ['end', o.end], ['start', o.start], ['both', o.both])}
          />
          <Sel
            {...common}
            path="style"
            label={t.style}
            options={pairs(
              ['solid', o.solid],
              ['dashed', o.dashed],
              ['dotted', o.dotted],
              ['wavy', o.wavy],
              ['coil', o.coil],
            )}
          />
          <Swatches {...common} label={t.color} />
        </>
      );
    case 'polyline':
      return (
        <>
          <Check {...common} path="closed" label="↺" />
          <Check {...common} path="fill" label={t.fill} />
          <Swatches {...common} label={t.color} />
        </>
      );
    case 'circle':
      return (
        <>
          <Num {...common} path="c.x" label="x" />
          <Num {...common} path="c.y" label="y" />
          <Num {...common} path="r" label={t.radius} />
          <Check {...common} path="fill" label={t.fill} />
          <Swatches {...common} label={t.color} />
        </>
      );
    case 'arc':
      return (
        <>
          <Num {...common} path="c.x" label="x" />
          <Num {...common} path="c.y" label="y" />
          <Num {...common} path="r" label={t.radius} />
          <Num {...common} path="a0" label={`${t.angles} ↦`} step={5} />
          <Num {...common} path="a1" label={`${t.angles} ↤`} step={5} />
          <Swatches {...common} label={t.color} />
        </>
      );
    case 'curve':
      return <Swatches {...common} label={t.color} />;
    case 'text':
      return (
        <>
          <Num {...common} path="at.x" label="x" />
          <Num {...common} path="at.y" label="y" />
          <Txt {...common} path="text" label={t.text2} />
          <Sel
            {...common}
            path="anchor"
            label={t.label}
            options={pairs(
              ['center', o.center],
              ['above', o.above],
              ['below', o.below],
              ['left', o.left],
              ['right', o.right],
            )}
          />
        </>
      );
    case 'angle':
      return (
        <>
          <Num {...common} path="v.x" label="x" />
          <Num {...common} path="v.y" label="y" />
          <Num {...common} path="r" label={t.radius} />
          <Num {...common} path="a0" label={`${t.angles} ↦`} step={5} />
          <Num {...common} path="a1" label={`${t.angles} ↤`} step={5} />
          <Txt {...common} path="label" label={t.label} hint="$\theta$" />
        </>
      );
    case 'axes':
      return (
        <>
          <Num {...common} path="xmin" label="x min" step={1} />
          <Num {...common} path="xmax" label="x max" step={1} />
          <Num {...common} path="ymin" label="y min" step={1} />
          <Num {...common} path="ymax" label="y max" step={1} />
          <Check {...common} path="grid" label={t.grid} />
          <Check {...common} path="ticks" label={t.ticks} />
        </>
      );
    case 'plot':
      return (
        <>
          <Sel
            {...common}
            path="mode"
            label={t.mode}
            options={pairs(['cartesian', o.cartesian], ['param', o.param], ['polar', o.polar])}
          />
          <div className="col-span-2">
            <Txt
              {...common}
              path="expr"
              label={s.mode === 'cartesian' ? 'y =' : s.mode === 'param' ? 'x(t) =' : 'r(θ) ='}
              hint="2x+1"
            />
          </div>
          {s.mode === 'param' && (
            <div className="col-span-2">
              <Txt {...common} path="expr2" label={t.exprY} hint="sen(t)" />
            </div>
          )}
          <Num {...common} path="from" label={`${t.domain}: de`} />
          <Num {...common} path="to" label="até" />
          {s.mode === 'cartesian' && (
            <Sel
              {...common}
              path="area"
              label={t.area}
              options={pairs(
                ['none', o.areaNone],
                ['axis', o.areaAxis],
                ['between', o.areaBetween],
              )}
            />
          )}
          {s.mode === 'cartesian' && s.area === 'between' && (
            <Txt {...common} path="other" label="g(x) =" hint="x" />
          )}
          <Swatches {...common} label={t.color} />
          <p className="col-span-2 text-xs text-muted-foreground">{t.helpExpr}</p>
        </>
      );
    case 'field':
      return (
        <>
          <Txt {...common} path="fx" label="Fx(x, y) =" />
          <Txt {...common} path="fy" label="Fy(x, y) =" />
          <Num {...common} path="xmin" label="x min" step={1} />
          <Num {...common} path="xmax" label="x max" step={1} />
          <Num {...common} path="ymin" label="y min" step={1} />
          <Num {...common} path="ymax" label="y max" step={1} />
          <Num {...common} path="step" label="Δ" step={0.5} />
          <Swatches {...common} label={t.color} />
          <p className="col-span-2 text-xs text-muted-foreground">{t.helpExpr}</p>
        </>
      );
    case 'piece':
      return (
        <>
          <div className="col-span-2">
            <PieceSelect s={s} up={up} t={t} />
          </div>
          <Num {...common} path="at.x" label="x" />
          <Num {...common} path="at.y" label="y" />
          <Num {...common} path="scale" label={t.size} />
          <Num {...common} path="rot" label={t.rot} step={15} />
        </>
      );
    case 'raw':
      return <p className="col-span-2 text-xs text-muted-foreground">{t.noVisual}</p>;
  }
}

export function PieceSelect({
  s,
  up,
  t,
}: {
  s: Extract<ShapeData, { kind: 'piece' }>;
  up: Update;
  t: TikzStrings;
}) {
  const locale = t.open === 'TikZ figures' ? 'en' : 'pt';
  const cats: PieceCategory[] = ['mechanics', 'circuits', 'feynman'];
  return (
    <Field label={t.pieces}>
      <select
        className={FIELD}
        value={s.piece}
        onChange={(e) => up((x) => ({ ...x, piece: e.target.value }) as ShapeData)}
      >
        {cats.map((c) => (
          <optgroup key={c} label={t[c]}>
            {PIECES.filter((p) => p.category === c).map((p) => (
              <option key={p.id} value={p.id}>
                {locale === 'en' ? p.en : p.pt}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </Field>
  );
}

/** Formulário das propriedades da forma selecionada. */
export function TikzInspector({ shape, update }: { shape: Shape | undefined; update: Update }) {
  const t = useTikzT();
  const error = useMemo(() => (shape ? shapeError(stripId(shape)) : null), [shape]);
  if (!shape) return <p className="p-3 text-sm text-muted-foreground">{t.nothing}</p>;
  const data = stripId(shape);
  return (
    <div className="space-y-2 p-3" data-testid="tikz-inspector">
      <div className="grid grid-cols-2 gap-2">
        {data.kind === 'raw' ? (
          <textarea
            className={`${FIELD} col-span-2 font-mono`}
            rows={4}
            value={data.code}
            onChange={(e) => update((x) => ({ ...x, code: e.target.value }) as ShapeData)}
          />
        ) : (
          <Fields s={data} up={update} t={t} />
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-md bg-danger/10 p-2 text-xs text-danger"
          data-testid="tikz-error"
        >
          {error}
        </p>
      )}
    </div>
  );
}
