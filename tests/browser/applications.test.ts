import { expect, test, type Page } from "@playwright/test";

import {
  createFalseBoard,
  type FalseBoardControls,
  type FalseBoardOptions,
  type FalseFault,
} from "../console/false_board.ts";
import {
  createFalseRegistry,
  type FalsePackage,
} from "../registry/false_registry.ts";
import { checkView, collectErrors, useRegistry } from "./helpers.ts";

type ControlledWindow = Window & { board: FalseBoardControls };

const PACKAGES: readonly FalsePackage[] = [
  { name: "dev.xila.clock", version: "0.6.1", summary: "Shows the time." },
  { name: "dev.xila.weather", version: "0.7.1", summary: "Shows the weather." },
  {
    name: "org.example.alarm",
    version: "1.0.0",
    summary: "Rings.",
  },
];
const origin = (version: string, repository?: string) => ({
  version,
  archiveDigest: "00",
  ...(repository && { repository }),
});
const BOARD: FalseBoardOptions = {
  console: "privileged",
  identity: { board: "wt32-sc01-plus", storageFree: 1_900_000 },
  applications: [
    { name: "dev.xila.clock", origin: origin("0.5.0", "xila") },
    { name: "dev.xila.digits", origin: origin("0.6.1", "xila") },
  ],
  stepTime: 30,
};

/** Shows the applications of a board on which an administrator is signed in. */
async function open(
  page: Page,
  options: FalseBoardOptions = {},
  packages: readonly FalsePackage[] | undefined = PACKAGES,
) {
  const files = createFalseRegistry(packages);
  await useRegistry(page, files);
  await page.addInitScript(`{
    const { serial, controls } = (${createFalseBoard.toString()})(${JSON.stringify({ ...BOARD, ...options })});
    Object.defineProperty(navigator, "serial", { value: serial });
    window.board = controls;
  }`);
  await page.goto("/#connection/applications");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  return files;
}

const setFault = (page: Page, fault: FalseFault) =>
  page.evaluate(
    (value) => (window as unknown as ControlledWindow).board.setFault(value),
    fault,
  );
const operations = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as ControlledWindow).board.operations(),
  );
const heading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Applications" });

/** Opens the question of an operation and accepts it. */
async function start(page: Page, name: string, action = name) {
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: action }).click();
}

test("a person updates, installs and removes an application", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await open(page);
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText("2 installed, 1.9 MB")).toBeVisible();
  await checkView(page);
  await start(page, "Update Clock", "Update");
  await expect(page.getByRole("dialog").getByRole("progressbar")).toBeVisible();
  await expect(page.locator(".notice")).toHaveText("Clock 0.6.1 is installed.");
  await expect(page.getByRole("button", { name: "Update Clock" })).toHaveCount(
    0,
  );
  await start(page, "Install Weather", "Install");
  await expect(
    page.getByRole("button", { name: "Remove Weather" }),
  ).toBeVisible();
  await start(page, "Remove Digits");
  await expect(page.locator(".notice")).toHaveText("Digits is removed.");
  await expect(page.getByText("2 installed")).toBeVisible();
  await start(page, "Recover");
  await expect(page.locator(".notice")).toHaveText(/^Done\./);
  expect(errors.filter((text) => !text.includes("404"))).toEqual([]);
});

test("a person reads the message of the board before a consent", async ({
  page,
}) => {
  const services =
    "The package org.example.alarm has services that start with the device: ring (/executables/ring, network: connect)\nTo accept them, add --allow-services";
  await open(page, { services });
  await start(page, "Install org.example.alarm", "Install");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText(services);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await dialog.evaluate((node) => node.scrollWidth - node.clientWidth),
    ).toBe(0);
  }
  await checkView(page);
  await dialog.getByRole("button", { name: "Accept and install" }).click();
  await expect(page.locator(".notice")).toHaveText(/1\.0\.0 is installed/);
  const consents = (await operations(page))
    .filter(({ request }) => request === "install")
    .map(({ allowServices }) => allowServices);
  expect(consents).toEqual([false, true]);
});

test("a failure shows its reason and the text of the board as text", async ({
  page,
}) => {
  await open(page);
  await setFault(page, {
    request: "install",
    code: "not-trusted",
    report: { text: "<b>wrong</b> signature", isComplete: true },
  });
  await start(page, "Install Weather", "Install");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("Do not use it.");
  await expect(dialog.getByRole("button", { name: "Try again" })).toHaveCount(
    0,
  );
  await dialog.getByText("Log", { exact: true }).click();
  await expect(dialog.getByText("<b>wrong</b> signature")).toBeVisible();
  await checkView(page);
});

for (const [code, action, question] of [
  ["incomplete", "Recover", "End the interrupted change?"],
  ["local-origin", "Remove Clock", "Remove Clock?"],
  ["other-repository", "Remove Clock", "Remove Clock?"],
] as const)
  test(`the error ${code} offers the way out`, async ({ page }) => {
    await open(page);
    await setFault(page, { request: "install", code });
    await start(page, "Update Clock", "Update");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: action })
      .click();
    await expect(page.getByRole("dialog", { name: question })).toBeVisible();
  });

test("a board that cannot do an operation gets the offer of an update", async ({
  page,
}) => {
  await open(page, { fault: { request: "applications", code: "unsupported" } });
  await expect(page.getByRole("alert")).toContainText(
    "does not have this function",
  );
  await expect(heading(page)).toBeVisible();
  await checkView(page);
  await page.getByRole("link", { name: "Install or update Xila" }).click();
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Install or update Xila" }),
  ).toBeVisible();
});

test("the list of the board stays without the registry", async ({ page }) => {
  const files = await open(page);
  await expect(heading(page)).toBeVisible();
  const contents = [...files];
  files.clear();
  await page.getByRole("link", { name: "Board", exact: true }).click();
  await page.getByRole("link", { name: "Applications", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "cannot read the package registry",
  );
  await expect(
    page.getByRole("button", { name: "Remove Clock" }),
  ).toBeVisible();
  await checkView(page);
  for (const [address, content] of contents) files.set(address, content);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("button", { name: "Install Weather" }),
  ).toBeVisible();
});

test("an account without rights sees the list and no button", async ({
  page,
}) => {
  await open(page, { console: "unprivileged" });
  await expect(page.getByText("cannot change the applications")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^(Install|Update|Remove|Recover)/ }),
  ).toHaveCount(0);
  await checkView(page);
});

test("a cable that is pulled out during an installation says that the result is not known", async ({
  page,
}) => {
  await open(page, { stop: "install" });
  await start(page, "Update Clock", "Update");
  await expect(page.getByRole("dialog").getByRole("status")).toHaveText(
    /^Check the signatures/,
  );
  await page.evaluate(() =>
    (window as unknown as ControlledWindow).board.unplug(),
  );
  await expect(page.getByRole("alert")).toContainText(
    "its result is not known",
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await checkView(page);
});

test("the page reads the board again after an operation that failed", async ({
  page,
}) => {
  await open(page);
  await setFault(page, { request: "remove-application", code: "incomplete" });
  await start(page, "Remove Clock");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("last step failed");
  const reads = async () =>
    (await operations(page)).filter(({ request }) => request === "applications")
      .length;
  const before = await reads();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect.poll(reads).toBe(before + 1);
});

test("a long name stays in a narrow window", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const name = "org.example.garden-irrigation-control-of-the-house";
  await open(page, { applications: [{ name }] }, [
    { name: "org.example.weather-station-display", version: "1.0.0" },
  ]);
  const overflow = () =>
    page.evaluate(() => {
      const element =
        document.querySelector("[role=dialog]") ?? document.documentElement;
      return element.scrollWidth - element.clientWidth;
    });
  await page.getByRole("button", { name: `Remove ${name}` }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await overflow()).toBe(0);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await overflow()).toBe(0);
});
