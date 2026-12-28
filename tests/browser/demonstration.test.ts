import { expect, test } from "@playwright/test";

import { checkView } from "./helpers.ts";

test("the start view opens the demonstration", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Explore the demonstration" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "WT32-SC01" }),
  ).toBeFocused();
  await expect(page).toHaveTitle("Board - Xila board manager");
  await page.getByRole("link", { name: "Leave the demonstration" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Manage your Xila board" }),
  ).toBeFocused();
});

test("the view of the board is accessible at each width in both themes", async ({
  page,
}) => {
  await page.goto("/#demonstration/board");
  await checkView(page);
});
