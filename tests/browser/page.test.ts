import { expect, test } from "@playwright/test";

import { checkView } from "./helpers.ts";

test("the start view is accessible at each width in both themes", async ({
  page,
}) => {
  await page.goto("/");
  await checkView(page);
});

test("the selected theme stays after a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Use the dark theme" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(
    page.getByRole("button", { name: "Use the light theme" }),
  ).toBeVisible();
});
