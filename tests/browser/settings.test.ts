import { expect, test, type Page } from "@playwright/test";

import {
  createFalseBoard,
  type FalseBoardControls,
  type FalseBoardOptions,
} from "../console/false_board.ts";
import { checkView, collectErrors } from "./helpers.ts";

type ControlledWindow = Window & { board: FalseBoardControls };

const PASSWORD = "network secret";
const BOARD: FalseBoardOptions = {
  console: "privileged",
  identity: { board: "wt32-sc01-plus" },
  settings: {
    timeZone: { name: "Europe/Paris", rule: "CET-1CEST,M3.5.0,M10.5.0/3" },
    timeServers: ["pool.ntp.org"],
  },
};

/** Shows the settings of a board on which an administrator is signed in. */
async function open(
  page: Page,
  options: FalseBoardOptions = {},
  board: FalseBoardOptions = BOARD,
) {
  await page.addInitScript(`{
    const { serial, controls } = (${createFalseBoard.toString()})(${JSON.stringify({ ...board, ...options })});
    Object.defineProperty(navigator, "serial", { value: serial });
    window.board = controls;
  }`);
  await page.goto("/#connection/settings");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
}

const operations = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as ControlledWindow).board.operations(),
  );
const heading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Settings" });
const save = (page: Page) =>
  page.getByRole("dialog").getByRole("button", { name: "Save" }).click();

async function restart(page: Page) {
  await page.getByRole("button", { name: "Restart the board" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Restart the board" })
    .click();
}

test("a person changes the time zone and the name, and no other setting", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await open(page);
  await expect(heading(page)).toBeVisible();
  await checkView(page);
  const zone = page.getByRole("combobox", { name: "Time zone" });
  await expect(zone).toHaveValue("Europe/Paris");
  const name = page.getByRole("textbox", { name: "Name of the board" });
  await expect(name).toHaveValue("");
  await zone.selectOption("Asia/Tokyo");
  await name.fill("kitchen");
  await page.getByRole("button", { name: "Save the settings" }).click();
  await expect(page.getByRole("dialog")).toContainText("Asia/Tokyo");
  await save(page);
  await expect(page.locator(".notice")).toHaveText(/^Saved\./);
  await expect(zone).toHaveValue("Asia/Tokyo");
  expect(
    (await operations(page)).filter((o) => o["request"] !== "settings"),
  ).toEqual([
    {
      request: "change-settings",
      timeZone: { name: "Asia/Tokyo", rule: "rule of Asia/Tokyo" },
      hostName: "kitchen",
    },
  ]);
  expect(errors).toEqual([]);
});

test("the password of a network is only in its input, and only before the start", async ({
  page,
}) => {
  await open(page);
  await page.getByLabel("Name of the network").fill("Garden");
  const password = page.getByLabel("Password of the network");
  await page.getByRole("button", { name: "Save the network" }).click();
  // The browser asks for the password.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await password.fill(PASSWORD);
  await page.getByRole("button", { name: "Save the network" }).click();
  await expect(page.getByRole("dialog")).toContainText("Garden");
  await checkView(page);
  expect(await page.content()).not.toContain(PASSWORD);
  await save(page);
  await expect(page.locator(".notice")).toHaveText(/^Saved\./);
  await expect(password).toHaveValue("");
  expect((await operations(page)).at(-2)).toEqual({
    request: "set-wifi",
    name: "Garden",
    password: PASSWORD,
  });
  expect(
    await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location]),
    ),
  ).not.toContain(PASSWORD);
});

test("a refused password shows the rule and is not sent again", async ({
  page,
}) => {
  await open(page);
  await page.getByLabel("Name of the network").fill("Garden");
  await page.getByLabel("Password of the network").fill("short");
  await page.getByRole("button", { name: "Save the network" }).click();
  await save(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("8 to 63 characters");
  await expect(dialog.getByRole("button", { name: "Try again" })).toHaveCount(
    0,
  );
  await checkView(page);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByLabel("Name of the network")).toHaveValue("Garden");
});

test("an open network needs a clear choice", async ({ page }) => {
  await open(page);
  await page.getByLabel("Name of the network").fill("Cafe");
  await page.getByLabel("Password of the network").fill(PASSWORD);
  await page
    .getByRole("checkbox", { name: "This network has no password" })
    .check();
  await expect(page.getByLabel("Password of the network")).toHaveCount(0);
  await page.getByRole("button", { name: "Save the network" }).click();
  await expect(page.getByRole("dialog")).toContainText("with an open one?");
  await save(page);
  await expect(page.locator(".notice")).toHaveText(/^Saved\./);
  expect((await operations(page)).at(-2)).toEqual({
    request: "set-wifi",
    name: "Cafe",
    password: null,
  });
});

test("a lost cable says that the result is not known", async ({ page }) => {
  await open(page, { stop: "change-settings" });
  await page.getByRole("textbox", { name: "Name of the board" }).fill("a");
  await page.getByRole("button", { name: "Save the settings" }).click();
  await save(page);
  await expect(page.getByRole("dialog").getByRole("progressbar")).toBeVisible();
  await page.evaluate(() =>
    (window as unknown as ControlledWindow).board.unplug(),
  );
  await expect(page.getByRole("alert")).toContainText("it is not known if");
  await expect(page.getByRole("alert")).toContainText("save them again");
  await expect(
    page.getByRole("button", { name: "Connect again" }),
  ).toBeVisible();
});

for (const [title, options] of [
  ["a port that disappears", { restartTime: 1500 }],
  ["a USB bridge", { restartTime: 3000, keepsPort: true }],
] as const)
  test(`the page connects again after a restart with ${title}`, async ({
    page,
  }) => {
    // Nobody is signed in on the console, as after a start.
    await open(page, options, {
      accounts: [{ name: "alix", password: "a secret", administrator: true }],
    });
    const signIn = async () => {
      await page.getByLabel("User name").fill("alix");
      await page.getByLabel("Password", { exact: true }).fill("a secret");
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(heading(page)).toBeVisible();
    };
    await signIn();
    const reminder = page.locator(".head").getByText(/^Saved\./);
    await expect(reminder).toHaveCount(0);
    await page.getByRole("textbox", { name: "Name of the board" }).fill("a");
    await page.getByRole("button", { name: "Save the settings" }).click();
    await save(page);
    await expect(reminder).toBeVisible();
    await restart(page);
    await expect(
      page
        .getByText(/^The board restarts/)
        .filter({ visible: true })
        .last(),
    ).toBeVisible();
    const note = page.getByText(
      "The board started again. Sign in to continue.",
    );
    await expect(note).toBeVisible({ timeout: 15_000 });
    await signIn();
    await expect(note).toHaveCount(0);
    await expect(reminder).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    const { asked } = await page.evaluate(() =>
      (window as unknown as ControlledWindow).board.state(),
    );
    expect(asked).toBe(1);
  });

test("a board that always answers did not restart", async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.getByRole("textbox", { name: "Name of the board" }).fill("a");
  await page.getByRole("button", { name: "Save the settings" }).click();
  await save(page);
  const reminder = page.locator(".head").getByText(/^Saved\./);
  await expect(reminder).toBeVisible();
  await restart(page);
  await expect(
    page
      .getByText(/^The board restarts/)
      .filter({ visible: true })
      .last(),
  ).toBeVisible();
  await page.clock.runFor(20_000);
  await expect(page.getByRole("alert")).toContainText("did not restart");
  await expect(reminder).toBeVisible();
  await checkView(page);
});

test("an account without rights reads the settings", async ({ page }) => {
  await open(page, { console: "unprivileged" });
  await expect(page.getByText("cannot change the settings")).toBeVisible();
  await expect(page.getByText("Not set")).toBeVisible();
  await expect(page.getByRole("button", { name: /Save|Restart/ })).toHaveCount(
    0,
  );
  await checkView(page);
});
