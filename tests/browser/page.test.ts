import { expect, test } from "@playwright/test";

import { checkView } from "./helpers.ts";

test("the start view is accessible at each width in both themes", async ({
  page,
}) => {
  await page.goto("/");
  await checkView(page);
});

test("the footer names the version of the page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/^Page [0-9a-f]{10}$/)).toBeVisible();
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

test("a page without the browser module offers no connection", async ({
  page,
}) => {
  await page.goto("/#connection");
  await expect(
    page.getByRole("heading", { name: "Manage your Xila board" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Xila board manager");
  await expect(page.getByRole("link", { name: "Connect a board" })).toHaveCount(
    0,
  );
});
