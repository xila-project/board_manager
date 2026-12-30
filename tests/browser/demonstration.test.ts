import { expect, test } from "@playwright/test";

import { checkView, collectErrors } from "./helpers.ts";

test("the start view opens the demonstration", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Explore the demonstration" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "WT32-SC01 Plus" }),
  ).toBeFocused();
  await expect(page).toHaveTitle("Board - Xila board manager");
  await page.getByRole("link", { name: "Leave the demonstration" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Manage your Xila board" }),
  ).toBeFocused();
});

test("the header has the pages, also in the menu of a phone", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/");
  const pages = page.getByRole("navigation", { name: "Pages" });
  await pages.getByRole("link", { name: "Firmware" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Install or update Xila" }),
  ).toBeFocused();
  await expect(pages.getByRole("link", { name: "Firmware" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole("button", { name: "Menu" }).press("Enter");
  const menu = page.getByRole("dialog");
  await checkView(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await page.getByRole("button", { name: "Menu" }).click();
  await menu.getByRole("link", { name: "Your board" }).click();
  await expect(menu).toHaveCount(0);
  await expect(
    page.getByRole("heading", { level: 1, name: "Your board" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

for (const view of ["board", "applications", "settings"])
  test(`the view ${view} is accessible at each width in both themes`, async ({
    page,
  }) => {
    await page.goto(`/#demonstration/${view}`);
    await checkView(page);
  });

test("the windows of an operation are accessible", async ({ page }) => {
  await page.goto("/#demonstration/applications");
  for (const name of ["Install Weather", "Remove Clock"]) {
    await page.getByRole("button", { name }).click();
    const dialog = page.getByRole("dialog", { name: `${name}?` });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleDescription(/\S/);
    await checkView(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name })).toBeFocused();
  }
});

test("an installation with the keyboard shows its steps and changes the board", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/#demonstration/applications");
  await page.getByRole("button", { name: "Install Weather" }).press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Free storage necessary")).toBeVisible();
  await expect(dialog.getByText(/duration/i)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Install" }).press("Enter");
  await expect(
    dialog.getByRole("progressbar", { name: "Install Weather" }),
  ).toBeVisible();
  // Escape does not stop or hide the operation.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog.getByText("Send the files to the board")).toBeVisible();
  // A screen reader hears the name of each step.
  await expect(dialog.getByRole("status")).toHaveText(
    "Check the signatures and install the application",
  );
  await expect(page.locator(".notice")).toHaveText(
    "Weather 0.7.0 is installed.",
  );
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Remove Weather" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Board", exact: true }).click();
  await expect(
    page.getByRole("img", { name: /^Screen of the simulated board:.*Weather/ }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("the Back button does not hide an operation that runs", async ({
  page,
}) => {
  await page.goto("/");
  await page.goto("/#demonstration/settings");
  await page.getByRole("link", { name: "Applications", exact: true }).click();
  await page.getByRole("button", { name: "Remove Clock" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Remove Clock" }).click();
  await page.goBack();
  await expect(dialog.getByRole("progressbar")).toBeVisible();
  await expect(page).toHaveURL(/#demonstration\/applications$/);
  await expect(page.locator(".notice")).toHaveText("Clock is removed.");
  await page.goBack();
  await expect(
    page.getByRole("heading", { level: 1, name: "Settings" }),
  ).toBeVisible();
});

test("an application without sufficient storage has no button", async ({
  page,
}) => {
  await page.goto("/#demonstration/applications");
  await expect(page.getByText("needs 1.2 MB of free storage")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Install Story Writer" }),
  ).toHaveCount(0);
});

test("the search reports its number of results", async ({ page }) => {
  await page.goto("/#demonstration/applications");
  const search = page.getByRole("searchbox", { name: "Search" });
  await search.fill("snake");
  await expect(
    page.getByRole("button", { name: "Install Serpent" }),
  ).toBeVisible();
  await expect(page.getByText("1 application", { exact: true })).toBeAttached();
  await search.fill("nothing like this");
  await expect(
    page.getByRole("status").filter({ hasText: "No other application" }),
  ).toBeAttached();
});

test("a refused setting shows its rule, and a saved one stays", async ({
  page,
}) => {
  await page.goto("/#demonstration/settings");
  const servers = page.getByRole("textbox", { name: "Time servers" });
  const save = page.getByRole("button", { name: "Save the settings" });
  const dialog = page.getByRole("dialog");
  await save.click();
  await expect(page.getByText(/^You did not change/)).toBeVisible();
  await servers.fill("not_a_server");
  await save.click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("1 to 3 names");
  await dialog.getByRole("button", { name: "Close" }).click();
  await servers.fill("time.example 10.0.0.1");
  await save.click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".notice")).toHaveText(/^Saved\./);
  await page.getByRole("link", { name: "Board", exact: true }).click();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(servers).toHaveValue("time.example 10.0.0.1");
});
