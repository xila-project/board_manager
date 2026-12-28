import { expect, test, type Page } from "@playwright/test";

import {
  createFalseBoard,
  type FalseBoardControls,
  type FalseBoardOptions,
} from "../console/false_board.ts";
import { checkView, collectErrors } from "./helpers.ts";

const PASSWORD = "a secret of the test";
const BOARD: FalseBoardOptions = {
  accounts: [
    { name: "alix", password: PASSWORD, administrator: true },
    { name: "guest", password: PASSWORD },
  ],
  identity: {
    board: "wt32-sc01-plus",
    version: "0.1.0",
    commit: "0123456789abcdef",
    buildDate: "2026-12-28",
    storageSize: 3_900_000,
    storageFree: 1_900_000,
  },
};

type ControlledWindow = Window & { board: FalseBoardControls };

/** Opens the view with a false board on the port. */
async function open(page: Page, options: FalseBoardOptions = {}) {
  const board = JSON.stringify({ ...BOARD, ...options });
  await page.addInitScript(`{
    const { serial, controls } = (${createFalseBoard.toString()})(${board});
    Object.defineProperty(navigator, "serial", { value: serial });
    window.board = controls;
  }`);
  await page.goto("/#connection");
}

async function connect(page: Page, options: FalseBoardOptions = {}) {
  await open(page, options);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
}

async function signIn(page: Page, name = "alix", password = PASSWORD) {
  await page.getByLabel("User name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

const control = (page: Page, action: "unplug" | "restart" | "silence") =>
  page.evaluate(
    (name) => (window as unknown as ControlledWindow).board[name](),
    action,
  );
const isPortOpen = (page: Page) =>
  page.evaluate(
    () => (window as unknown as ControlledWindow).board.state().open,
  );
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });

test("the start view leads to a board, its version and its sign-in", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await open(page);
  await page.goto("/#");
  await page.getByRole("link", { name: "Connect a board" }).click();
  await expect(page).toHaveTitle("Your board - Xila board manager");
  await expect(heading(page, "Your board")).toBeFocused();
  await checkView(page);

  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(heading(page, "WT32-SC01 Plus")).toBeVisible();
  await expect(page.getByRole("definition")).toHaveText([
    "Xila 0.1.0",
    "28 December 2026",
    "0123456789",
  ]);
  await expect(heading(page, "Sign in")).toBeFocused();
  await checkView(page);

  await signIn(page);
  await expect(heading(page, "Signed in as alix")).toBeFocused();
  await expect(
    page.getByText("This account is an administrator."),
  ).toBeVisible();
  await expect(page.getByRole("definition").last()).toHaveText(
    "1.9 MB of 3.9 MB",
  );
  await checkView(page);

  await page.getByRole("button", { name: "Sign out and disconnect" }).click();
  await expect(heading(page, "Your board")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await isPortOpen(page)).toBe(false);
  expect(errors).toEqual([]);
});

test("a refused sign-in empties the password and keeps the name", async ({
  page,
}) => {
  await connect(page);
  await signIn(page, "alix", "false password");
  await expect(page.getByRole("alert")).toContainText(
    "The board refused the sign-in.",
  );
  await expect(page.getByLabel("User name")).toHaveValue("alix");
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(heading(page, "Signed in as alix")).toBeVisible();
});

test("a password stays in no part of the page", async ({ page }) => {
  const messages: string[] = [];
  const requests: string[] = [];
  page.on("console", (message) => messages.push(message.text()));
  page.on("request", (request) =>
    requests.push(`${request.url()} ${request.postData() ?? ""}`),
  );
  await connect(page);
  await page.getByLabel("User name").fill("alix");
  const field = page.getByLabel("Password", { exact: true });
  await expect(field).toHaveAttribute("type", "password");
  await field.fill(PASSWORD);
  // The input is empty before the board can answer.
  const value = await page.evaluate(() => {
    document.querySelector("form")?.requestSubmit();
    return document.querySelector<HTMLInputElement>("#password")?.value;
  });
  expect(value).toBe("");
  await expect(heading(page, "Signed in as alix")).toBeVisible();
  const kept = await page.evaluate(async () => [
    location.href,
    document.documentElement.outerHTML,
    JSON.stringify(history.state),
    JSON.stringify({ ...localStorage }),
    JSON.stringify({ ...sessionStorage }),
    document.cookie,
    JSON.stringify(await indexedDB.databases()),
    JSON.stringify(await caches.keys()),
  ]);
  for (const text of [...kept, ...messages, ...requests])
    expect(decodeURIComponent(text)).not.toContain(PASSWORD);
});

test("a board without an account gets its first one", async ({ page }) => {
  await connect(page, { accounts: [] });
  await expect(heading(page, "Create the first account")).toBeVisible();
  await checkView(page);
  await page.getByLabel("User name").fill("alix");
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  const repeat = page.getByLabel("Password again");
  await repeat.fill("another one");
  await page.getByRole("button", { name: "Create the account" }).click();
  await expect(repeat).toBeFocused();
  expect(
    await repeat.evaluate((input: HTMLInputElement) => input.validationMessage),
  ).toBe("The two passwords are different.");
  await repeat.fill(PASSWORD);
  await page.getByRole("button", { name: "Create the account" }).click();
  await expect(heading(page, "Signed in as alix")).toBeVisible();
});

test("an administrator permits the management of a board", async ({ page }) => {
  await connect(page, { enabled: false });
  await signIn(page);
  await expect(heading(page, "Allow management")).toBeFocused();
  await checkView(page);
  await page.getByRole("button", { name: "Allow management" }).click();
  await expect(heading(page, "Signed in as alix")).toBeVisible();
});

test("another user cannot permit the management, and cannot change the board", async ({
  page,
}) => {
  await connect(page, { enabled: false });
  await signIn(page, "guest");
  await page.getByRole("button", { name: "Allow management" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Sign in as an administrator.",
  );
});

test("a cable that is pulled out ends the session", async ({ page }) => {
  await connect(page);
  await signIn(page);
  await expect(heading(page, "Signed in as alix")).toBeVisible();
  await control(page, "unplug");
  await expect(page.getByRole("alert")).toContainText(
    "The connection to the board stopped.",
  );
  await expect(heading(page, "Signed in as alix")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Connect again" }),
  ).toBeVisible();
  await checkView(page);
});

test("a session that the board ended asks for the sign-in again", async ({
  page,
}) => {
  await page.clock.install();
  await connect(page);
  await signIn(page);
  await expect(heading(page, "Signed in as alix")).toBeVisible();
  // The timers of a sleeping computer do not run.
  await page.clock.fastForward(60_000);
  await expect(page.getByRole("alert")).toContainText(
    "The board ended the session.",
  );
  await expect(heading(page, "Signed in as alix")).toHaveCount(0);
  await expect(page.getByRole("definition")).toHaveCount(3);
  await signIn(page);
  await expect(heading(page, "Signed in as alix")).toBeVisible();
});

test("a page that slept shows no old state while the board does not answer", async ({
  page,
}) => {
  await page.clock.install();
  await connect(page);
  await signIn(page);
  await expect(heading(page, "Signed in as alix")).toBeVisible();
  await control(page, "silence");
  await page.clock.fastForward(60_000);
  await expect(page.getByText("The page did not run")).toBeVisible();
  await expect(heading(page, "Signed in as alix")).toBeHidden();
  await page.clock.runFor(11_000);
  await expect(page.getByRole("alert")).toContainText(
    "The board does not answer.",
  );
});

test("the user stops the wait for a silent board", async ({ page }) => {
  await page.clock.install();
  await connect(page, { startTime: 3_600_000 });
  await expect(page.getByText("The page waits for the board.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(
    page.getByRole("button", { name: "Connect", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await isPortOpen(page)).toBe(false);

  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.clock.runFor(31_000);
  await expect(page.getByRole("alert")).toContainText(
    "The board does not answer.",
  );
});

test("another view ends the session and closes the port", async ({ page }) => {
  await connect(page);
  await signIn(page);
  await expect(heading(page, "Signed in as alix")).toBeVisible();
  await page.goto("/#firmware");
  await expect(heading(page, "Install Xila")).toBeVisible();
  await expect.poll(() => isPortOpen(page)).toBe(false);
  await page.goto("/#connection");
  await expect(heading(page, "Your board")).toBeVisible();
});

test("a text of the board stays text", async ({ page }) => {
  const markup = '<img src=x onerror="document.title=1"><b>text</b>';
  await connect(page, {
    identity: { board: markup, version: markup, buildDate: markup },
    refusal: { code: "failed", message: markup.repeat(4) },
  });
  await expect(heading(page, markup)).toBeVisible();
  await signIn(page);
  await expect(page.getByRole("alert")).toContainText(markup);
  await expect(page.locator("main :is(img, b)")).toHaveCount(0);
  await checkView(page);
});

test("a browser without Web Serial shows no button that fails", async ({
  page,
}) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as { serial?: unknown }).serial;
  });
  await page.goto("/#connection");
  await expect(page.getByText("This browser cannot open")).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect" })).toHaveCount(0);
});
