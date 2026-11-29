import { Role } from "@whitebank/core";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/status";
import { Card } from "@/components/ui/card";
import { PageSkeleton } from "@/components/ui/skeleton";
import { apiRead, getMe } from "@/lib/api";
import type { Applicant, Product } from "@/lib/types";
import { CaptureForm } from "./capture-form";

export default function NewApplicationPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewApplication />
    </Suspense>
  );
}

async function NewApplication() {
  const me = await getMe();
  if (me.role !== Role.LOAN_OFFICER) redirect("/queue");
  const [applicants, product] = await Promise.all([apiRead<Applicant[]>("/applicants"), apiRead<Product>("/products/PL")]);
  return (
    <>
      <PageHeader title="New application" description={`${product.name} · decided automatically on submission`} />
      <Card className="max-w-2xl">
        <CaptureForm applicants={applicants} product={product} />
      </Card>
    </>
  );
}
