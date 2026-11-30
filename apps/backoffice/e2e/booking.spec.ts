import { expect, test } from "@playwright/test";
import { Api, alertWith, arrange, confirm, openCase, resetAll, signIn, signOut, USERS } from "./support";

test.beforeEach(resetAll);

test('F1 booked end to end (scenario "F1 booked end to end")', async ({ page }) => {
  const f1 = await arrange.f1Approved();
  await signIn(page, USERS.marco);
  await openCase(page, f1.id);
  await page.getByRole("button", { name: "Simulate offer acceptance and e-signature" }).click();
  await confirm(page, "Record acceptance and e-signature?");
  await expect(page.getByTestId("status").first()).toHaveText("DOCUMENTS_SIGNED");
  await expect(page.getByTestId("offer")).toContainText("₱147,000.00");
  await page.getByRole("button", { name: "Submit booking for checker" }).click();
  await confirm(page, "Submit booking for checker?");
  await expect(page.getByTestId("status").first()).toHaveText("BOOKING_PENDING_CHECK");
  await signOut(page);

  await signIn(page, USERS.ella);
  await openCase(page, f1.id);
  await page.getByRole("button", { name: "Approve booking" }).click();
  await confirm(page, "Approve booking?");
  await expect(page.getByTestId("status").first()).toHaveText("DISBURSED");
  const payout = page.getByTestId("payout");
  await expect(payout).toContainText("₱147,000.00");
  await expect(payout).toContainText("Synthetic Savings ••4410");
  await expect(payout).toContainText("SIMULATED");
  await expect(page.getByTestId("account-link")).toHaveText(/^LN-\d{4}-\d{4}$/);
});

test('Failed action shows the API detail (scenario "Failed action shows the API detail")', async ({ page }) => {
  const f1 = await arrange.f1Approved();
  await (await Api.as(USERS.paolo)).setMode("e-signature", "OUTAGE");
  await signIn(page, USERS.marco);
  await openCase(page, f1.id);
  await page.getByRole("button", { name: "Simulate offer acceptance and e-signature" }).click();
  await confirm(page, "Record acceptance and e-signature?");
  await expect(alertWith(page, "The e-signature service is unavailable; nothing was signed. Try again.")).toBeVisible();
  await expect(page.getByTestId("status").first()).toHaveText("APPROVED");
});

test('F1 schedule (scenario "F1 schedule")', async ({ page }) => {
  const f1 = await arrange.f1Approved();
  await arrange.signedAndSubmitted(f1.id);
  const done = await (await Api.as(USERS.ella)).call<{ accountNumber: string }>("POST", `/applications/${f1.id}/booking/approve`);
  await signIn(page, USERS.marco);
  await openCase(page, f1.id);
  await page.getByTestId("account-link").click();
  await expect(page).toHaveURL(new RegExp(`/loan-accounts/${done.accountNumber}$`));
  await expect(page.getByTestId("instalment")).toHaveCount(24);
  for (const row of await page.getByTestId("instalment").all()) await expect(row).toContainText("₱8,050.00");
  const totals = page.getByTestId("totals");
  await expect(totals).toContainText("₱150,000.00");
  await expect(totals).toContainText("₱43,200.00");
  await expect(totals).toContainText("₱193,200.00");
  await expect(page.getByTestId("reconciled")).toHaveText("Reconciled");
});

test('Toggle a simulator (scenario "Toggle a simulator")', async ({ page }) => {
  await signIn(page, USERS.paolo);
  await page.goto("/simulators");
  await expect(page.getByText(/^Demo only/)).toBeVisible();
  const bureau = page.getByTestId("sim-credit-bureau");
  await bureau.getByLabel("credit-bureau mode").selectOption("OUTAGE");
  await bureau.getByRole("button", { name: "Set" }).click();
  await expect(bureau.getByTestId("mode")).toHaveText("OUTAGE");
  await bureau.getByLabel("credit-bureau mode").selectOption("NORMAL");
  await bureau.getByRole("button", { name: "Set" }).click();
  await expect(bureau.getByTestId("mode")).toHaveText("NORMAL");
  await expect(page.getByTestId("sim-core-banking").getByRole("option", { name: "TIMEOUT_AFTER_CREATE" })).toHaveCount(1);
  for (const s of ["credit-bureau", "aml-screening", "statement-analysis", "e-signature", "disbursement"]) {
    await expect(page.getByTestId(`sim-${s}`).getByRole("option", { name: "TIMEOUT_AFTER_CREATE" })).toHaveCount(0);
  }
});

test('Lost core answer and retry (scenario "Lost core answer and retry")', async ({ page }) => {
  const f2 = await arrange.f2Approved();
  await arrange.signedAndSubmitted(f2.id);

  await signIn(page, USERS.ella);
  await page.goto("/simulators");
  const core = page.getByTestId("sim-core-banking");
  await core.getByLabel("core-banking mode").selectOption("TIMEOUT_AFTER_CREATE");
  await core.getByRole("button", { name: "Set" }).click();
  await expect(core.getByTestId("mode")).toHaveText("TIMEOUT_AFTER_CREATE");
  await openCase(page, f2.id);
  await page.getByRole("button", { name: "Approve booking" }).click();
  await confirm(page, "Approve booking?");
  await expect(page.getByTestId("status").first()).toHaveText("BOOKING_FAILED");
  await expect(page.getByTestId("last-error")).toBeVisible();
  await expect(page.getByTestId("attempts")).toHaveText("1");
  const key = await page.getByTestId("core-key").textContent();
  await page.goto("/simulators");
  await core.getByLabel("core-banking mode").selectOption("NORMAL");
  await core.getByRole("button", { name: "Set" }).click();
  await expect(core.getByTestId("mode")).toHaveText("NORMAL");
  await signOut(page);

  await signIn(page, USERS.marco);
  await openCase(page, f2.id);
  await page.getByRole("button", { name: "Retry booking" }).click();
  await confirm(page, "Retry booking?");
  await expect(page.getByTestId("status").first()).toHaveText("DISBURSED");
  await expect(page.getByTestId("attempts")).toHaveText("2");
  await expect(page.getByTestId("core-key")).toHaveText(key!);
});
