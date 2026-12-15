import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.97] [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground shadow-sm hover:brightness-110',
        ghost: 'hover:bg-muted text-foreground',
        outline: 'border border-border bg-panel hover:bg-muted',
        subtle: 'bg-muted hover:brightness-95 dark:hover:brightness-125',
        danger: 'bg-danger text-white shadow-sm hover:brightness-110',
      },
      size: {
        sm: 'h-7 px-2 text-xs pointer-coarse:h-10',
        md: 'h-8 px-3 pointer-coarse:h-10',
        icon: 'h-8 w-8 pointer-coarse:size-10',
        'icon-sm': 'h-7 w-7 pointer-coarse:size-10',
      },
    },
    defaultVariants: { variant: 'ghost', size: 'md' },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
});
