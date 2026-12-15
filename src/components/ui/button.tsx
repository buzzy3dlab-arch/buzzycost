import { cva, type VariantProps } from 'class-variance-authority';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { ComponentProps } from 'react';

const buttonVariants = cva('inline-flex items-center justify-center gap-2 font-semibold disabled:cursor-not-allowed disabled:opacity-50', {
  variants: { variant: { primary: 'primary', secondary: '' }, size: { default: '', small: 'min-h-8 px-2 py-1' } },
  defaultVariants: { variant: 'secondary', size: 'default' }
});

type ButtonProps = ComponentProps<'button'> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={twMerge(clsx(buttonVariants({ variant, size }), className))} {...props} />;
}
