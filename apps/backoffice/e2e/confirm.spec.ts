import { expect, test, type Page } from "@playwright/test";
import { withDb } from "./db";
import { Api, alertWith, arrange, confirm, dialogNamed, openCase, resetAll, signIn, USERS } from "./support";

/** Confirmation of consequential actions (change confirm-consequential-actions). */
test.beforeEach(resetAll);

async function status(id: string) {
  return (await (await Api.as(USERS.rina)).call<{ status: string }>("GET", `/applications/${id}`)).status;
}

async function activityCount(id: string) {
  return (await (await Api.as(USERS.rina)).call<unknown[]>("GET", `/applications/${id}/activity`)).length;
}

async function f1PendingCheck() {
  const f1 = await arrange.f1Approved();
  await arrange.signedAndSubmitted(f1.id);
  return f1;
}

async function expectNoDialog(page: Page) {
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test('Booking approval is confirmed with its figures (scenario "Booking approval is confirmed with its figures")', async ({ page }) => {
  const f1 = await f1PendingCheck();
  await signIn(page, USERS.ella);
  await openCase(page, f1.id);
  await page.getByRole("button", { name: "Approve booking" }).click();
  const dialog = dialogNamed(page, "Approve booking?");
  await expect(dialog).toContainText("This creates the loan account and pays ₱147,000.00 to Synthetic Savings ••4410 (SIMULATED).");
  // Focus starts on Cancel, so a stray Enter sends nothing.
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm(page, "Approve booking?");
  await expect(page.getByTestId("status").first()).toHaveText("DISBURSED");
});

test('Cancel sends nothing (scenario "Cancel sends nothing")', async ({ page }) => {
  const f1 = await f1PendingCheck();
  const before = await activityCount(f1.id);
  await signIn(page, USERS.ella);
  await openCase(page, f1.id);

  await page.getByRole("button", { name: "Approve booking" }).click();
  const dialog = dialogNamed(page, "Approve booking?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Approve booking" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(page.getByTestId("status").first()).toHaveText("BOOKING_PENDING_CHECK");
  expect(await status(f1.id)).toBe("BOOKING_PENDING_CHECK");
  expect(await activityCount(f1.id)).toBe(before);
});

test('Override approval is confirmed (scenario "Override approval is confirmed")', async ({ page }) => {
  const f2 = await arrange.f2PendingApproval();
  await signIn(page, USERS.rina);
  await openCase(page, f2.id);
  const panel = page.getByTestId("action-panel");
  await panel.getByLabel("I am the required second approval").check();
  await panel.getByRole("button", { name: "Approve" }).click();
  await expect(dialogNamed(page, "Approve this loan?")).toContainText("You approve ₱120,000.00 over 36 months as the required second approval.");
  await confirm(page, "Approve this loan?");
  await expect(page.getByTestId("status").first()).toHaveText("APPROVED");
});

test('Invalid input opens no dialog (scenario "Invalid input opens no dialog")', async ({ page }) => {
  const reviewed = await arrange.f2Reviewed();
  await signIn(page, USERS.paolo);
  await openCase(page, reviewed.id);
  const panel = page.getByTestId("action-panel");
  await panel.getByLabel("Recommendation").selectOption("COUNTER_OFFER");
  await panel.getByLabel("Amount (₱)").fill("120000");
  await panel.getByLabel("Tenor (months)").fill("36");
  await panel.getByLabel("Rationale").fill("Thin file; a lower amount keeps repayments affordable.");
  await panel.getByRole("button", { name: "Submit recommendation" }).click();
  await expect(alertWith(page, "This recommendation differs from the requested terms; pick an override reason.")).toBeVisible();
  await expectNoDialog(page);
  expect(await status(reviewed.id)).toBe("REFERRED");

  // Same case (one open application per applicant): the valid recommendation through the API, then Rina.
  await (await Api.as(USERS.paolo)).call("POST", `/applications/${reviewed.id}/recommendation`, {
    action: "COUNTER_OFFER", amountCentavos: "12000000", tenorMonths: 36, overrideReason: "O06", rationale: "Thin file; lower amount keeps repayments affordable.",
  });
  const pending = reviewed;
  await signIn(page, USERS.rina);
  await openCase(page, pending.id);
  const approver = page.getByTestId("action-panel");
  await approver.getByRole("button", { name: "Approve" }).click();
  await expect(alertWith(page, "Tick to confirm your approval is the required second approval.")).toBeVisible();
  await expectNoDialog(page);
  await approver.getByLabel("Decision", { exact: true }).selectOption("DECLINE");
  await approver.getByLabel("Decline reason").selectOption("");
  await approver.getByRole("button", { name: "Decline" }).click();
  await expect(alertWith(page, "Pick a decline reason.")).toBeVisible();
  await expectNoDialog(page);
  expect(await status(pending.id)).toBe("PENDING_APPROVAL");
});

test('Unconfirmed actions run directly (scenario "Unconfirmed actions run directly")', async ({ page }) => {
  const f2 = await arrange.f2Referred();
  await signIn(page, USERS.paolo);
  await openCase(page, f2.id);
  const panel = page.getByTestId("action-panel");
  await panel.getByLabel("Bank statements, last 3 months").check();
  await panel.getByRole("button", { name: "Request information" }).click();
  await expect(page.getByTestId("status").first()).toHaveText("INFO_REQUESTED");
  await expectNoDialog(page);
});

test('The API still decides after confirmation (scenario "The API still decides after confirmation")', async ({ page }) => {
  const f2 = await arrange.f2Reviewed();
  await signIn(page, USERS.paolo);
  await openCase(page, f2.id);
  await withDb((c) => c.query(`UPDATE staff_user SET role = 'COMPLIANCE' WHERE username = 'paolo.tan'`));
  const panel = page.getByTestId("action-panel");
  await panel.getByLabel("Recommendation").selectOption("COUNTER_OFFER");
  await panel.getByLabel("Amount (₱)").fill("120000");
  await panel.getByLabel("Tenor (months)").fill("36");
  await panel.getByLabel("Override reason (if the terms differ)").selectOption("O06");
  await panel.getByLabel("Rationale").fill("Thin file; a lower amount keeps repayments affordable.");
  await panel.getByRole("button", { name: "Submit recommendation" }).click();
  await confirm(page, "Submit recommendation?");
  await expect(alertWith(page, "Your role (COMPLIANCE) is not permitted to perform this action.")).toBeVisible();
  expect(await status(f2.id)).toBe("REFERRED");
});
