import { expect, test, type FrameLocator, type Page } from "@playwright/test";

import {
  createFalseBoard,
  type FalseBoardControls,
  type FalseBoardOptions,
} from "../console/false_board.ts";
import { checkView, collectErrors } from "./helpers.ts";
import { click, openIn } from "./host_page.ts";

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

/** Puts a false board on the port of the next page, also of a page in a frame. */
async function useBoard(page: Page, options: FalseBoardOptions = {}) {
  const board = JSON.stringify({ ...BOARD, ...options });
  await page.addInitScript(`{
    const { serial, controls } = (${createFalseBoard.toString()})(${board});
    Object.defineProperty(navigator, "serial", { value: serial });
    window.board = controls;
  }`);
}

/** Opens the view with a false board on the port. */
async function open(page: Page, options: FalseBoardOptions = {}) {
  await useBoard(page, options);
  await page.goto("/#connection");
}

async function connect(page: Page, options: FalseBoardOptions = {}) {
  await open(page, options);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
}

async function signIn(
  page: Page | FrameLocator,
  name = "alix",
  password = PASSWORD,
) {
  await page.getByLabel("User name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

const status = (page: Page) => page.getByRole("status").first();
const control = (page: Page, action: "unplug" | "restart" | "silence") =>
  page.evaluate(
    (name) => (window as unknown as ControlledWindow).board[name](),
    action,
  );
const stateOf = (page: Page) =>
  page.evaluate(() => (window as unknown as ControlledWindow).board.state());
const isPortOpen = async (page: Page) => (await stateOf(page)).open;
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });

test("the start view leads to a board, its version and its sign-in", async ({
  page,
}) => {
  // It examines three views in each width and theme.
  test.slow();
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
  await expect(heading(page, "Your board")).toBeFocused();
  await expect(status(page)).toHaveText("The board is disconnected.");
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
  await page.keyboard.press("Enter");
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

test("the input is empty before the board answers to the password", async ({
  page,
}) => {
  await connect(page, { ignored: "authenticate" });
  await signIn(page);
  await expect(page.getByText("The board checks the password.")).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
});

test("another board on the port does not get the password", async ({
  page,
}) => {
  await connect(page);
  await expect(heading(page, "WT32-SC01 Plus")).toBeVisible();
  await page.evaluate(() =>
    (window as unknown as ControlledWindow).board.replace({
      board: "wt32-sc01",
    }),
  );
  await signIn(page);
  await expect(page.getByRole("alert")).toContainText(
    "The page did not send the password.",
  );
  await expect(heading(page, "WT32-SC01")).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  await signIn(page);
  await expect(heading(page, "Signed in as alix")).toBeVisible();
});

test("a second click on Connect does nothing", async ({ page }) => {
  await open(page);
  await page
    .getByRole("button", { name: "Connect", exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await expect(heading(page, "WT32-SC01 Plus")).toBeVisible();
  expect(await stateOf(page)).toMatchObject({ asked: 1, opened: 1 });
  await page.goto("/#firmware");
  await expect.poll(() => isPortOpen(page)).toBe(false);
});

test("an error without a text shows what the module tells", async ({
  page,
}) => {
  await connect(page, { refusal: { code: "strange", message: "a reason" } });
  await signIn(page);
  await expect(page.getByRole("alert")).toContainText("The operation stopped.");
  await expect(page.getByRole("alert")).toContainText("a reason");
});

test("a refused first account gives the reason of the board", async ({
  page,
}) => {
  const refusal = {
    code: "invalid-argument",
    message: "The name is too long.",
  };
  await connect(page, { accounts: [], refusal });
  await page.getByLabel("User name").fill("alix");
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Password again").fill(PASSWORD);
  await page.getByRole("button", { name: "Create the account" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText(
    "The user name or the password is not valid.",
  );
  await expect(alert).toContainText("The name is too long.");
  await expect(page.getByLabel("Password again")).toHaveValue("");
});

test("a password that no board accepts gives the rule, and the board gets nothing", async ({
  page,
}) => {
  await connect(page, { accounts: [] });
  await expect(
    page.getByLabel("Password", { exact: true }),
  ).toHaveAccessibleDescription(/start with ~XC/);
  await expect(page.getByLabel("User name")).toHaveAccessibleDescription(
    /1 to 32 characters/,
  );
  await page.getByLabel("User name").fill("alix");
  await page.getByLabel("Password", { exact: true }).fill("~XC secret");
  await page.getByLabel("Password again").fill("~XC secret");
  await page.getByRole("button", { name: "Create the account" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "The user name or the password is not valid.",
  );
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  const requests = await page.evaluate(() =>
    (window as unknown as ControlledWindow).board.requests(),
  );
  expect(requests.join()).not.toContain("secret");
});

test("a session of another person has no name", async ({ page }) => {
  await connect(page, { console: "privileged" });
  await expect(heading(page, "This board is already signed in")).toBeVisible();
});

test("a session of another person has the name that the board gives", async ({
  page,
}) => {
  await connect(page, { console: "privileged", consoleName: "guest" });
  await expect(heading(page, "Signed in as guest")).toBeVisible();
});

test("an administrator of the console has no name", async ({ page }) => {
  await connect(page, { console: "privileged", consoleName: "root" });
  await expect(heading(page, "Signed in as an administrator")).toBeVisible();
});

test("a request without a name has its own text for a refusal", async ({
  page,
}) => {
  await connect(page, {
    console: "privileged",
    enabled: false,
    refusal: { code: "invalid-argument", message: "a reason" },
  });
  await page.getByRole("button", { name: "Allow management" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("The board cannot do this request.");
  await expect(alert).toContainText("a reason");
  await expect(alert).not.toContainText("password");
});

test("a click as the first event after a sleep keeps the password", async ({
  page,
}) => {
  await page.clock.install();
  await connect(page);
  await page.getByLabel("User name").fill("alix");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill(PASSWORD);
  await control(page, "silence");
  // The page asks for the state, and gets no answer before the sleep.
  await page.clock.runFor(3_500);
  await page
    .getByRole("button", { name: "Sign in" })
    .evaluate((button: HTMLButtonElement) => {
      (window as unknown as ControlledWindow).board.silence(false);
      const now = performance.now.bind(performance);
      performance.now = () => now() + 20_000;
      button.click();
    });
  await expect(page.getByRole("alert")).toContainText(
    "The board does another operation.",
  );
  await expect(password).toHaveValue(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(heading(page, "Signed in as alix")).toBeVisible();
});

test("a busy port names the other tabs, and the title has the focus", async ({
  page,
}) => {
  await connect(page, { busy: true });
  await expect(page.getByRole("alert")).toContainText(
    "each other tab of this page",
  );
  await expect(heading(page, "Your board")).toBeFocused();
});

test("a board without an account gets its first one", async ({ page }) => {
  await connect(page, { accounts: [] });
  await expect(heading(page, "Create the first account")).toBeVisible();
  await expect(page.getByText("Keep its password")).toBeVisible();
  for (const label of ["Password", "Password again"])
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
  await checkView(page);
  await page.getByLabel("User name").fill("alix");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill(PASSWORD);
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
  await expect(heading(page, "Your board")).toBeFocused();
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
  await expect(status(page)).toContainText("The page did not run");
  await expect(
    page.locator("main p:not([role])", { hasText: "The page did not run" }),
  ).toBeVisible();
  await expect(heading(page, "Signed in as alix")).toBeHidden();
  await page.clock.runFor(11_000);
  await expect(page.getByRole("alert")).toContainText(
    "The board does not answer.",
  );
});

test("a window closes when the board stops answering", async ({ page }) => {
  await page.clock.install();
  await open(page, { console: "privileged" });
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Restart the board" }).click();
  await expect(dialog).toBeVisible();
  await control(page, "silence");
  await page.clock.fastForward(60_000);
  await expect(dialog).toHaveCount(0);
  await expect(status(page)).toContainText("The page did not run");
  await page.evaluate(() =>
    (window as unknown as ControlledWindow).board.silence(false),
  );
  await page.clock.runFor(5000);
  // The board answers again, and needs a new session.
  await expect(heading(page, "Sign in")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  const requests = await page.evaluate(() =>
    (window as unknown as ControlledWindow).board.requests(),
  );
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.join()).not.toContain("restart");
});

test("the user stops the wait for a silent board", async ({ page }) => {
  await page.clock.install();
  await open(page, { startTime: 3_600_000 });
  // A screen reader reads a change only in an element that exists before it.
  await expect(status(page)).toBeEmpty();
  await status(page).evaluate((element) => (element.id = "kept"));
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.locator("#kept")).toContainText("The page waits");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(
    page.getByRole("button", { name: "Connect", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await isPortOpen(page)).toBe(false);

  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.clock.runFor(31_000);
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("The board does not answer.");
  // An old firmware does not answer at its sign-in prompt.
  await expect(alert).toContainText("a build from before 30 December 2026");
  await expect(
    alert.getByRole("link", { name: "Install or update Xila" }),
  ).toBeVisible();
});

test("a board with an older protocol gets the way to the update", async ({
  page,
}) => {
  await connect(page, { protocol: 4 });
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("too old for this page");
  await checkView(page);
  await alert.getByRole("link", { name: "Install or update Xila" }).click();
  await expect(heading(page, "Install or update Xila")).toBeFocused();
});

test("the page asks before another view ends the session", async ({ page }) => {
  await open(page);
  await page.goto("/#firmware");
  await page.goto("/#connection");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  // Without a session, there is nothing to lose.
  await page.getByRole("link", { name: "Demonstration" }).click();
  await expect(page.getByText("No board is connected.")).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await signIn(page);
  await expect(heading(page, "Signed in as alix")).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Disconnect the board?" });
  const link = (name: string) => page.getByRole("link", { name, exact: true });
  const ways = [
    () => link("Demonstration").click(),
    () => page.goBack(),
    () => link("Xila board manager, start").click(),
    () => link("Install or update").click(),
  ];
  for (const leave of ways) {
    await expect(dialog).toHaveCount(0);
    await leave();
    await expect(dialog).toContainText("Input that you did not save is lost.");
    await expect(page).toHaveURL(/#connection$/);
    if (leave === ways.at(-1)) break;
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(heading(page, "Signed in as alix")).toBeVisible();
    expect(await isPortOpen(page)).toBe(true);
  }
  await checkView(page);
  await dialog.getByRole("button", { name: "Disconnect" }).click();
  await expect(heading(page, "Install or update Xila")).toBeFocused();
  await expect(page).toHaveURL(/#firmware$/);
  await expect.poll(() => isPortOpen(page)).toBe(false);
  await page.goto("/#connection");
  await expect(heading(page, "Your board")).toBeVisible();
});

for (const [width, height] of [
  [1440, 900],
  [390, 844],
  [720, 450],
] as const)
  test(`the question shows completely in the website at ${width} pixels`, async ({
    page,
    baseURL,
  }) => {
    await useBoard(page);
    await page.setViewportSize({ width, height });
    const frame = await openIn(page, `${baseURL}`);
    await click(page, frame.getByRole("link", { name: "Connect a board" }));
    const connect = { name: "Connect", exact: true };
    await click(page, frame.getByRole("button", connect));
    await signIn(frame);
    await expect(
      frame.getByRole("heading", { name: "Signed in as alix" }),
    ).toBeVisible();
    const overview = frame.getByRole("link", { name: "Overview" });
    const dialog = frame.getByRole("dialog", { name: "Disconnect the board?" });
    const goBack = () => page.evaluate(() => history.back());
    for (const leave of [() => click(page, overview), goBack]) {
      await leave();
      await expect(dialog).toBeInViewport({ ratio: 1 });
      // The header of the website does not cover it.
      expect((await dialog.boundingBox())?.y).toBeGreaterThanOrEqual(64);
      await click(page, dialog.getByRole("button", { name: "Cancel" }));
      await expect(dialog).toHaveCount(0);
    }
  });

test("the question closes when the session ends without an answer", async ({
  page,
}) => {
  await connect(page);
  await signIn(page);
  await page.getByRole("link", { name: "Demonstration" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await control(page, "unplug");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText(
    "The connection to the board stopped.",
  );
  await expect(heading(page, "Your board")).toBeFocused();
});

test("two fast changes of the address give one question", async ({ page }) => {
  await connect(page);
  await signIn(page);
  await expect(heading(page, "Signed in as alix")).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let events = 0;
        addEventListener("hashchange", () => {
          if (++events === 2) requestAnimationFrame(() => resolve());
        });
        location.hash = "#firmware";
        location.hash = "#demonstration";
      }),
  );
  const dialog = page.getByRole("dialog", { name: "Disconnect the board?" });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/#connection$/);
  await dialog.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByText("No board is connected.")).toBeVisible();
  await expect(page).toHaveURL(/#demonstration$/);
});

test("the browser asks before the page closes with a session", async ({
  page,
}) => {
  await connect(page, { console: "privileged" });
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByLabel("Name of the board").fill("kitchen");
  await page.getByRole("link", { name: "Demonstration" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Name of the board")).toHaveValue("kitchen");
  // The page still asks after an operation, which has its own question.
  await page.getByRole("button", { name: "Save the settings" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  const question = page.waitForEvent("dialog");
  const closed = page.close({ runBeforeUnload: true });
  expect((await question).type()).toBe("beforeunload");
  await (await question).accept();
  await closed;
});

test("a view that closes as soon as it is connected closes the port", async ({
  page,
}) => {
  await open(page);
  // Leaves the view before the next frame, when the effects of the new state
  // have not run.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector("main form")) return;
      observer.disconnect();
      history.replaceState(null, "", "#firmware");
      dispatchEvent(new HashChangeEvent("hashchange"));
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByRole("radio").first()).toBeVisible();
  await expect.poll(() => isPortOpen(page)).toBe(false);
  expect(await stateOf(page)).toMatchObject({ opened: 1 });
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
