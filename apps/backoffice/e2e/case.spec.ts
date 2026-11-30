import { expect, test } from "@playwright/test";
import { withDb } from "./db";
import { Api, alertWith, arrange, confirm, openCase, resetAll, signIn, signOut, USERS } from "./support";

test.beforeEach(resetAll);

test('Compliance is read-only (scenario "Compliance is read-only")', async ({ page }) => {
  const f1 = await arrange.f1Approved();
  await signIn(page, USERS.diane);
  await openCase(page, f1.id);
  await expect(page.getByText("Read-only access – Compliance can open every screen but cannot change anything.")).toBeVisible();
  await expect(page.getByTestId("action-panel")).toHaveCount(0);
  await page.goto("/simulators");
  await expect(page.getByRole("button", { name: "Set" })).toHaveCount(0);
  await expect(page.getByTestId("sim-core-banking").getByTestId("mode")).toHaveText("NORMAL");
});

test('Small screen (scenario "Small screen")', async ({ page }) => {
  const f1 = await arrange.f1Approved();
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, USERS.paolo);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Applications" })).toBeVisible();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Close menu" }).click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toHaveCount(0);
  for (const path of ["/queue", `/applications/${f1.id}`]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
  const decision = await page.getByTestId("decision-record").boundingBox();
  const timeline = await page.getByTestId("timeline").boundingBox();
  expect(timeline!.y).toBeGreaterThan(decision!.y + decision!.height - 1); // stacked, one column
});

test('F1 decision record and replay (scenario "F1 decision record and replay")', async ({ page }) => {
  const f1 = await arrange.f1Approved();
  const api = await (await Api.as(USERS.paolo)).call<{ score: number; pd: string }>("GET", `/applications/${f1.id}/decision`);
  await signIn(page, USERS.paolo);
  await openCase(page, f1.id);
  const record = page.getByTestId("decision-record");
  await expect(record.getByTestId("score")).toHaveText(String(api.score));
  await expect(record.getByTestId("pd")).toHaveText(`${api.pd}%`);
  await expect(record.getByLabel("Grade A")).toBeVisible();
  await expect(record.getByTestId("rule-result")).toHaveCount(7);
  await expect(record.locator('[data-testid="rule-result"][data-result="PASS"]')).toHaveCount(7);
  await expect(record).toContainText("v4");
  await expect(record).toContainText("PL-Score 3.2");
  await record.getByRole("button", { name: "Replay decision" }).click();
  await expect(page.getByText(/^Replay matches the stored decision/)).toBeVisible();
});

test('Decision record and replay follow read rights (scenario "Decision record and replay follow read rights")', async ({ page }) => {
  const f1 = await arrange.f1Approved();
  await signIn(page, USERS.marco);
  await openCase(page, f1.id);
  await expect(page.getByTestId("decision-record")).toBeVisible();
  await expect(page.getByRole("button", { name: "Replay decision" })).toHaveCount(0);
  await signOut(page);
  await signIn(page, USERS.ella);
  await openCase(page, f1.id);
  await expect(page.getByTestId("decision-record")).toHaveCount(0);
  await expect(page.getByTestId("decision-unavailable")).toHaveText("Your role cannot view the decision record.");
});

test('Simulated labels and timeline (scenario "Simulated labels and timeline")', async ({ page }) => {
  const f2 = await arrange.f2Referred();
  const paolo = await Api.as(USERS.paolo);
  const req = await paolo.call("POST", `/applications/${f2.id}/info-requests`, { items: ["BANK_STATEMENTS_3M"], dueInDays: 3 });
  await paolo.call("POST", `/applications/${f2.id}/info-requests/${req.id}/simulated-upload`);
  await signIn(page, USERS.paolo);
  await openCase(page, f2.id);
  const record = page.getByTestId("decision-record");
  await expect(record.getByText("SIMULATED · SimBureau")).toBeVisible();
  await expect(record.getByText("SIMULATED · SimAML")).toBeVisible();
  const upload = page.getByTestId("timeline-entry").filter({ hasText: "BORROWER_DOCUMENTS_UPLOADED" });
  await expect(upload).toContainText("Borrower (SIMULATED)");
  await expect(upload).toContainText("INFO_REQUESTED → REFERRED");
});

test('F2 referral to approval in the UI (scenario "F2 referral to approval in the UI")', async ({ page }) => {
  const f2 = await arrange.f2Referred();
  await signIn(page, USERS.paolo);
  await openCase(page, f2.id);
  const panel = page.getByTestId("action-panel");
  await panel.getByLabel("Bank statements, last 3 months").check();
  await panel.getByRole("button", { name: "Request information" }).click();
  await expect(page.getByTestId("status").first()).toHaveText("INFO_REQUESTED");
  await panel.getByRole("button", { name: "Simulate borrower upload" }).click();
  await expect(page.getByTestId("status").first()).toHaveText("REFERRED");
  await expect(page.getByTestId("review-history")).toContainText("₱54,800.00");

  await panel.getByLabel("Recommendation").selectOption("COUNTER_OFFER");
  await panel.getByLabel("Amount (₱)").fill("120000");
  await panel.getByLabel("Tenor (months)").fill("36");
  await panel.getByLabel("Override reason (if the terms differ)").selectOption("O06");
  await panel.getByLabel("Rationale").fill("Thin file; a lower amount keeps repayments affordable.");
  await panel.getByRole("button", { name: "Submit recommendation" }).click();
  await confirm(page, "Submit recommendation?");
  await expect(page.getByTestId("status").first()).toHaveText("PENDING_APPROVAL");
  await signOut(page);

  await signIn(page, USERS.rina);
  await openCase(page, f2.id);
  await expect(page.getByTestId("recommendation")).toContainText("Override above threshold");
  const approve = page.getByTestId("action-panel");
  const ack = approve.getByLabel("I am the required second approval");
  await expect(ack).toBeVisible();
  await ack.check();
  await approve.getByRole("button", { name: "Approve" }).click();
  await confirm(page, "Approve this loan?");
  await expect(page.getByTestId("status").first()).toHaveText("APPROVED");
  await expect(page.getByTestId("review-history")).toContainText("₱189,120.00");
});

test('Actions follow role and status (scenario "Actions follow role and status")', async ({ page }) => {
  const f2 = await arrange.f2Referred();
  const f1 = await arrange.f1Approved();
  await arrange.signedAndSubmitted(f1.id);
  await signIn(page, USERS.rina);
  await openCase(page, f2.id);
  await expect(page.getByTestId("action-panel")).toHaveCount(0);
  await signOut(page);
  await signIn(page, USERS.marco);
  await openCase(page, f1.id);
  await expect(page.getByTestId("action-panel")).toHaveCount(0);
  await signOut(page);
  await signIn(page, USERS.paolo);
  await openCase(page, f2.id);
  await expect(page.getByRole("button", { name: "Request information" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Recommend" })).toBeVisible();
  await signOut(page);
  await signIn(page, USERS.ella);
  await openCase(page, f1.id);
  await expect(page.getByRole("button", { name: "Approve booking" })).toBeVisible();
});

test('Refused action shows the API detail (scenario "Refused action shows the API detail")', async ({ page }) => {
  const f2 = await arrange.f2Referred();
  await signIn(page, USERS.paolo);
  await openCase(page, f2.id);
  await withDb((c) => c.query(`UPDATE staff_user SET role = 'COMPLIANCE' WHERE username = 'paolo.tan'`));
  const panel = page.getByTestId("action-panel");
  await panel.getByLabel("Bank statements, last 3 months").check();
  await panel.getByRole("button", { name: "Request information" }).click();
  await expect(alertWith(page, "Your role (COMPLIANCE) is not permitted to perform this action.")).toBeVisible();
  const app = await (await Api.as(USERS.rina)).call<{ status: string }>("GET", `/applications/${f2.id}`);
  expect(app.status).toBe("REFERRED");
});

test('Field errors shown on an action form (scenario "Field errors shown on an action form")', async ({ page }) => {
  const f2 = await arrange.f2Referred();
  await signIn(page, USERS.paolo);
  await openCase(page, f2.id);
  const panel = page.getByTestId("action-panel");
  await panel.getByLabel("Recommendation").selectOption("COUNTER_OFFER");
  await panel.getByLabel("Amount (₱)").fill("120000");
  await panel.getByLabel("Tenor (months)").fill("36");
  await panel.getByLabel("Rationale").fill("too short");
  await panel.getByRole("button", { name: "Submit recommendation" }).click();
  await expect(alertWith(page, "Write a rationale of 10 to 4,000 characters.")).toBeVisible();
  await panel.getByRole("button", { name: "Request information" }).click();
  await expect(alertWith(page, "Pick at least one item to request.")).toBeVisible();
  const app = await (await Api.as(USERS.rina)).call<{ status: string }>("GET", `/applications/${f2.id}`);
  expect(app.status).toBe("REFERRED");
});
