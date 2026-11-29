import { expect, test } from "@playwright/test";

const DOWN = "http://localhost:3200"; // backoffice pointed at a closed API port

test("an unreachable API shows the error page, not a crash page", async ({ page, context }) => {
  await context.addCookies([{ name: "wb_session", value: "any-token", url: DOWN }]);
  for (const path of ["/queue", "/applications/00000000-0000-4000-8000-000000000000", "/simulators"]) {
    await page.goto(DOWN + path);
    await expect(page.getByRole("heading", { name: "This page could not be loaded" })).toBeVisible();
    await expect(page.getByText(/Application error/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  }
});
