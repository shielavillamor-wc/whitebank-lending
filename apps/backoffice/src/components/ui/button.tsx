import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-[var(--radius-button)] text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500",
  {
    variants: {
      variant: {
        primary: "bg-ink-800 text-white hover:bg-ink-700",
        accent: "bg-gold-500 text-ink-900 hover:bg-gold-700 hover:text-white",
        secondary: "border border-lavender bg-white text-ink-800 hover:bg-slate-050",
        danger: "bg-red-700 text-white hover:bg-red-500",
        ghost: "text-ink-800 hover:bg-slate-050",
      },
      size: { sm: "h-8 px-3", md: "h-10 px-4", lg: "h-11 px-5" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
