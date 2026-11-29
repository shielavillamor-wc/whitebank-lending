import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import type { ReasonRef } from "@/lib/types";

const TONE: Record<string, "ok" | "warn" | "bad" | "info" | "plain"> = {
  SUBMITTED: "info",
  APPROVED: "ok",
  REFERRED: "warn",
  DECLINED: "bad",
  INFO_REQUESTED: "warn",
  PENDING_APPROVAL: "warn",
  DOCUMENTS_SIGNED: "info",
  BOOKING_PENDING_CHECK: "warn",
  BOOKING_FAILED: "bad",
  BOOKED: "info",
  DISBURSED: "ok",
};

export function StatusPill({ status }: { status: string }) {
  return (
    <Badge tone={TONE[status] ?? "plain"} data-testid="status">
      {status}
    </Badge>
  );
}

const GRADE_BG: Record<string, string> = {
  A: "bg-grade-a", B: "bg-grade-b", C: "bg-grade-c", D: "bg-grade-d", E: "bg-grade-e",
};

export function GradeBadge({ grade }: { grade: string | null | undefined }) {
  if (!grade) return <span className="text-slate-500">—</span>;
  return (
    <span className={cn("inline-flex size-6 items-center justify-center rounded-md text-xs font-bold text-white", GRADE_BG[grade])} aria-label={`Grade ${grade}`}>
      {grade}
    </span>
  );
}

export function ReasonCodes({ codes, showText = false }: { codes: ReasonRef[]; showText?: boolean }) {
  if (codes.length === 0) return <span className="text-slate-500">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {codes.map((r) => (
        <Badge key={r.code} tone="plain" title={r.staffText} className="font-mono">
          {r.code}
          {showText && <span className="font-sans font-normal"> · {r.staffText}</span>}
        </Badge>
      ))}
    </span>
  );
}

export function PageHeader({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-ink-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      </div>
      {children}
    </div>
  );
}
