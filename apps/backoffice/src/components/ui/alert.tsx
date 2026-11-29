import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const tones = {
  error: "border-red-500 bg-red-050 text-red-700",
  info: "border-blue-700 bg-blue-050 text-blue-700",
  warn: "border-gold-500 bg-gold-050 text-gold-700",
  ok: "border-green-700 bg-green-050 text-green-700",
};

export function Alert({ tone = "info", children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("rounded-[10px] border-l-4 px-3 py-2 text-sm", tones[tone], className)}>
      {children}
    </div>
  );
}
