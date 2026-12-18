import { useState } from 'react';

interface NameInputProps {
  initial?: string;
  depth: number;
  placeholder: string;
  onSubmit(name: string): void;
  onCancel(): void;
}

/** Campo inline: Enter confirma, Esc cancela, perder o foco confirma se houver mudança. */
export function NameInput({
  initial = '',
  depth,
  placeholder,
  onSubmit,
  onCancel,
}: NameInputProps) {
  const [value, setValue] = useState(initial);
  const commit = () => {
    const name = value.trim();
    if (name && name !== initial) onSubmit(name);
    else onCancel();
  };
  return (
    <li style={{ paddingLeft: 8 + depth * 14 + 18 }} className="py-0.5 pr-2">
      <input
        autoFocus
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        data-testid="tree-name-input"
        onChange={(e) => setValue(e.target.value)}
        // Seleciona o nome sem a extensão, como nos gerenciadores de arquivos.
        onFocus={(e) => {
          const dot = initial.lastIndexOf('.');
          e.target.setSelectionRange(0, dot > 0 ? dot : initial.length);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') onCancel();
        }}
        onBlur={commit}
        className="h-6 w-full rounded border border-primary bg-background px-1.5 text-sm outline-none ring-2 ring-primary/30"
      />
    </li>
  );
}
