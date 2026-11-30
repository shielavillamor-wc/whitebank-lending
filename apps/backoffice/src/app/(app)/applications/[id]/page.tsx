import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionPanel } from "@/components/case/action-panel";
import { ReplayButton } from "@/components/case/replay-button";
import {
  ActivityTimeline, BookingSection, CaseHeader, DecisionRecord, DecisionUnavailable, OfferSection, OutcomeBanner, ReviewHistory, StageBar,
} from "@/components/case/sections";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, apiOptional, apiRead, getMe } from "@/lib/api";
import { actionsFor, canReadDecision, canReadReview, canReplay } from "@/lib/roles";
import type { ActivityEntry, Application, Booking, Decision, Offer, Product, Review, ReviewCodes } from "@/lib/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function CasePage({ params }: PageProps<"/applications/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CaseView params={params} />
    </Suspense>
  );
}

/** The case: header, decision record, review, offer, booking, history and next actions (design D6, D7). */
async function CaseView({ params }: { params: PageProps<"/applications/[id]">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const me = await getMe();
  const res = await api<Application>(`/applications/${id}`);
  if (!res.ok) {
    if (res.status === 404) notFound();
    throw new Error(res.problem.detail);
  }
  const app = res.data;
  const actions = actionsFor(me.role, app.status);
  const [activity, decision, review, offer, booking, codes, product] = await Promise.all([
    apiRead<ActivityEntry[]>(`/applications/${id}/activity`),
    canReadDecision(me.role) ? apiOptional<Decision>(`/applications/${id}/decision`) : Promise.resolve(null),
    canReadReview(me.role) ? apiOptional<Review>(`/applications/${id}/review`) : Promise.resolve(null),
    apiOptional<Offer>(`/applications/${id}/offer`),
    apiOptional<Booking>(`/applications/${id}/booking`),
    apiOptional<ReviewCodes>("/review-codes"),
    actions.includes("RECOMMEND") ? apiOptional<Product>(`/products/${app.productCode}`) : Promise.resolve(null),
  ]);
  const openRequest = review?.infoRequests.find((r) => r.status === "OPEN") ?? null;
  const latestRecommendation = review?.recommendations.at(-1) ?? null;

  return (
    <div>
      <CaseHeader app={app} />
      <StageBar status={app.status} />
      <OutcomeBanner app={app} />
      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <div className="min-w-0 space-y-4">
          {canReadDecision(me.role) ? (
            decision && <DecisionRecord decision={decision} replay={canReplay(me.role) ? <ReplayButton decisionRecordId={decision.id} /> : undefined} />
          ) : (
            <DecisionUnavailable />
          )}
          {review && <ReviewHistory review={review} codes={codes} />}
          {offer && <OfferSection offer={offer} />}
          {booking && <BookingSection booking={booking} />}
        </div>
        <div className="min-w-0 space-y-4">
          <ActionPanel
            applicationId={app.id}
            actions={actions}
            codes={codes}
            product={product}
            openRequestId={openRequest?.id ?? null}
            latestRecommendation={latestRecommendation}
            requested={{ amountCentavos: app.amountCentavos, tenorMonths: app.tenorMonths }}
            offer={offer}
            booking={booking}
          />
          <ActivityTimeline entries={activity} />
        </div>
      </div>
    </div>
  );
}
