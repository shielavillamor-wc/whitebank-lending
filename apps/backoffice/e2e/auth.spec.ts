import { expect, test } from "@playwright/test";
import { resetCases } from "./db";
import { signIn, USERS } from "./support";
import { DEMO_PASSWORD } from "./env";

test.beforeAll(resetCases);

test('Successful sign-in (scenario "Successful sign-in")', async ({ page, context }) => {
  await signIn(page, USERS.paolo);
  await expect(page.getByTestId("me-name")).toHaveText("Paolo Tan");
  await expect(page.getByTestId("me-role")).toHaveText("Loan officer");
  const cookie = (await context.cookies()).find((c) => c.name === "wb_session");
  expect(cookie?.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("wb_session");
  const storage = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(storage).not.toMatch(/eyJ/);
});

test('Wrong password (scenario "Wrong password")', async ({ page, context }) => {
  await page.goto("/login");
  await page.getByLabel("Username").fill(USERS.paolo);
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Invalid username or password" })).toBeVisible();
  expect((await context.cookies()).some((c) => c.name === "wb_session")).toBe(false);
});

test('Unauthenticated visit (scenario "Unauthenticated visit")', async ({ page }) => {
  await page.goto("/applications/00000000-0000-4000-8000-000000000000");
  await expect(page).toHaveURL(/\/login$/);
});

test('Sign-out (scenario "Sign-out")', async ({ page, context }) => {
  await signIn(page, USERS.paolo);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await context.cookies()).some((c) => c.name === "wb_session")).toBe(false);
  await page.goto("/queue");
  await expect(page).toHaveURL(/\/login$/);
});

test('Officer navigation (scenario "Officer navigation")', async ({ page }) => {
  await signIn(page, USERS.paolo);
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const label of ["Work queue", "Applications", "New application", "Simulators"]) await expect(nav.getByRole("link", { name: label })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, USERS.marco);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "New application" })).toHaveCount(0);
  void DEMO_PASSWORD;
});
