import { expect, test } from "@playwright/test";
import { Api, alertWith, arrange, resetAll, signIn, signOut, USERS } from "./support";

test.beforeEach(resetAll);

test('Queue per role (scenario "Queue per role")', async ({ page }) => {
  await arrange.f2Referred();
  const f1 = await arrange.f1Approved();
  await arrange.signedAndSubmitted(f1.id);

  await signIn(page, USERS.paolo);
  const joel = page.getByTestId("case-row").filter({ hasText: "Joel Reyes" });
  await expect(joel).toContainText("REFERRED");
  await expect(joel).toContainText("R01");
  await expect(joel).toContainText("R06");
  await signOut(page);

  await signIn(page, USERS.ella);
  const maria = page.getByTestId("case-row").filter({ hasText: "Maria Santos" });
  await expect(maria).toContainText("BOOKING_PENDING_CHECK");
  await expect(page.getByTestId("case-row").filter({ hasText: "Joel Reyes" })).toHaveCount(0);
});

test('Filter all applications (scenario "Filter all applications")', async ({ page }) => {
  await arrange.f2Referred();
  const f1 = await arrange.f1Approved();
  await arrange.signedAndSubmitted(f1.id);
  await (await Api.as(USERS.ella)).call("POST", `/applications/${f1.id}/booking/approve`);

  await signIn(page, USERS.diane);
  await page.goto("/applications");
  await expect(page.getByTestId("case-row")).toHaveCount(2);
  await page.getByLabel("Status").selectOption("DISBURSED");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/status=DISBURSED/);
  await expect(page.getByTestId("case-row")).toHaveCount(1);
  await expect(page.getByTestId("case-row")).toContainText("Maria Santos");
});

test('Capture F1 (scenario "Capture F1")', async ({ page }) => {
  await signIn(page, USERS.paolo);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "New application" }).click();
  await page.getByLabel("Applicant").selectOption({ label: "Maria Santos · Lumen Health Systems" });
  await page.getByLabel("Amount (₱)").fill("150,000.00");
  await page.getByLabel("Tenor (months)").fill("24");
  for (const c of ["Credit bureau check", "Data processing (Data Privacy Act)", "Terms and conditions"]) await page.getByLabel(c).check();
  await page.getByRole("button", { name: "Submit application" }).click();

  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("status").first()).toHaveText("APPROVED");
  await expect(page.getByTestId("reference")).toHaveText(/^APP-\d{4}$/);
  const id = page.url().split("/").pop()!;
  const decision = await (await Api.as(USERS.paolo)).call<{ score: number; grade: string }>("GET", `/applications/${id}/decision`);
  expect(decision.grade).toBe("A");
  await expect(page.getByTestId("score")).toHaveText(String(decision.score));
  await expect(page.getByLabel("Grade A").first()).toBeVisible();
});

test('Invalid input is caught before sending (scenario "Invalid input is caught before sending")', async ({ page }) => {
  await signIn(page, USERS.paolo);
  await page.goto("/applications/new");
  await page.getByLabel("Applicant").selectOption({ label: "Maria Santos · Lumen Health Systems" });
  await page.getByLabel("Amount (₱)").fill("10000");
  await page.getByLabel("Tenor (months)").fill("48");
  await page.getByLabel("Credit bureau check").check();
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(alertWith(page, "Amount must be between ₱20,000.00 and ₱500,000.00.")).toBeVisible();
  await expect(alertWith(page, "Tenor must be 6 to 36 months.")).toBeVisible();
  await expect(alertWith(page, "All three consents are required before submitting.")).toBeVisible();
  expect(await (await Api.as(USERS.paolo)).call<unknown[]>("GET", "/applications")).toHaveLength(0);
});

test('API error shown on the form (scenario "API error shown on the form")', async ({ page }) => {
  const existing = await arrange.f1Approved();
  await signIn(page, USERS.paolo);
  await page.goto("/applications/new");
  await page.getByLabel("Applicant").selectOption({ label: "Maria Santos · Lumen Health Systems" });
  await page.getByLabel("Amount (₱)").fill("100000");
  await page.getByLabel("Tenor (months)").fill("12");
  for (const c of ["Credit bureau check", "Data processing (Data Privacy Act)", "Terms and conditions"]) await page.getByLabel(c).check();
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(alertWith(page, `Maria Santos already has an open Personal Loan application (${existing.reference}).`)).toBeVisible();
});
