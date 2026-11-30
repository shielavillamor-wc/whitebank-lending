import { expect, test } from "@playwright/test";

/**
 * Reviewer-stack smoke test (reviewer-docker design D4): F1 end to end through the
 * dockerised UI and API. Run against a fresh `docker compose up` (see playwright.docker.config.ts).
 */
test("F1 on the Docker stack: sign in, capture, APPROVED, replay the decision", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Username").fill("paolo.tan");
  await page.getByLabel("Password").fill("whitebank-demo");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/queue$/);

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "New application" }).click();
  await page.getByLabel("Applicant").selectOption({ label: "Maria Santos · Lumen Health Systems" });
  await page.getByLabel("Amount (₱)").fill("150,000.00");
  await page.getByLabel("Tenor (months)").fill("24");
  for (const c of ["Credit bureau check", "Data processing (Data Privacy Act)", "Terms and conditions"]) await page.getByLabel(c).check();
  await page.getByRole("button", { name: "Submit application" }).click();

  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("status").first()).toHaveText("APPROVED");

  const record = page.getByTestId("decision-record");
  await expect(record.getByLabel("Grade A")).toBeVisible();
  await record.getByRole("button", { name: "Replay decision" }).click();
  await expect(page.getByText(/^Replay matches the stored decision/)).toBeVisible();
});
