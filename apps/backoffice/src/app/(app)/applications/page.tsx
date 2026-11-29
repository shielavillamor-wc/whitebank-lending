import { APPLICATION_STATUSES } from "@whitebank/core";
import { Suspense } from "react";
import { ApplicationTable } from "@/components/application-table";
import { PageHeader } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { PageSkeleton } from "@/components/ui/skeleton";
import { apiRead } from "@/lib/api";
import type { Application } from "@/lib/types";

export default function ApplicationsPage({ searchParams }: PageProps<"/applications">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Applications searchParams={searchParams} />
    </Suspense>
  );
}

async function Applications({ searchParams }: { searchParams: PageProps<"/applications">["searchParams"] }) {
  const raw = (await searchParams).status;
  const status = typeof raw === "string" && (APPLICATION_STATUSES as readonly string[]).includes(raw) ? raw : "";
  const rows = await apiRead<Application[]>(status ? `/applications?status=${status}` : "/applications");
  return (
    <>
      <PageHeader title="Applications" description="Every personal loan application, newest first.">
        <form className="flex items-end gap-2" action="/applications">
          <div>
            <label htmlFor="status" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Status
            </label>
            <Select id="status" name="status" defaultValue={status}>
              <option value="">All statuses</option>
              {APPLICATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
          <Button type="submit" variant="secondary">Filter</Button>
        </form>
      </PageHeader>
      <Card>
        <ApplicationTable rows={rows} empty="No applications match." />
      </Card>
    </>
  );
}
