import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", {
  variants: {
    tone: {
      ok: "bg-green-050 text-green-700",
      warn: "bg-gold-050 text-gold-700",
      bad: "bg-red-050 text-red-700",
      info: "bg-blue-050 text-blue-700",
      plain: "bg-slate-050 text-slate-600",
      sim: "bg-lavender text-ink-800 font-mono tracking-wide",
    },
  },
  defaultVariants: { tone: "plain" },
});

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>;

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

/** Marks anything produced by a simulated external service (AGENTS.md). */
export function SimulatedTag({ provider }: { provider?: string }) {
  return (
    <Badge tone="sim" title={provider ? `${provider} is a simulated service` : "Simulated service"}>
      SIMULATED{provider ? ` · ${provider}` : ""}
    </Badge>
  );
}
