import { Suspense } from "react";
import { ApplicationTable } from "@/components/application-table";
import { PageHeader } from "@/components/status";
import { Card } from "@/components/ui/card";
import { PageSkeleton } from "@/components/ui/skeleton";
import { apiRead, getMe } from "@/lib/api";
import { QUEUE_STATUSES, ROLE_LABEL } from "@/lib/roles";
import type { Application } from "@/lib/types";

export default function QueuePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Queue />
    </Suspense>
  );
}

/** Cases waiting on the signed-in role (design D5). */
async function Queue() {
  const me = await getMe();
  const statuses = QUEUE_STATUSES[me.role];
  const lists =
    statuses === "ALL"
      ? [await apiRead<Application[]>("/applications")]
      : await Promise.all(statuses.map((s) => apiRead<Application[]>(`/applications?status=${s}`)));
  const rows = lists.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const what = statuses === "ALL" ? "every case (read-only)" : statuses.join(", ");
  return (
    <>
      <PageHeader title="Work queue" description={`${ROLE_LABEL[me.role]} · ${what}`} />
      <Card>
        <ApplicationTable rows={rows} empty="Nothing is waiting on you." />
      </Card>
    </>
  );
}
