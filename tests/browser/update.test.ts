import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  asked,
  portRequests,
  readSessions,
  remainingEvents,
  type Session,
} from "./false_serial.ts";
import { checkView, collectErrors } from "./helpers.ts";
import {
  digestAnswer,
  FILES,
  install,
  openQuestion,
  partitionTable,
  updateSession,
} from "./installation.ts";

const EQUAL = digestAnswer(partitionTable());
const OTHER = digestAnswer(Buffer.alloc(224, 0xff));
/** The ROM loader could not do the command. */
const FAILED = [0xc0, 1, 0x13, 4, 0, 0, 0, 0, 0, 1, 6, 0, 0, 0xc0];

const DATA = "accounts, applications, files, settings";

const openUpdate = (page: Page, sessions: readonly (Session | null)[]) =>
  openQuestion(
    page,
    "WT32-SC01 Plus",
    sessions.map((session) => session && asked(session)),
    {},
    "Update the firmware",
  );

const update = (dialog: Locator) =>
  dialog.getByRole("button", { name: "Update the firmware" }).click();

/** The page cannot ask the board, so it asks the user for the build date. */
async function confirm(dialog: Locator) {
  await dialog.getByRole("checkbox").check();
  await update(dialog);
}

test("an update writes the firmware on a board with the same partition table", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const dialog = await openUpdate(page, [updateSession(EQUAL)]);
  await expect(dialog).toHaveAccessibleDescription(
    /^Replaced.*the firmware.*Stays.*accounts, applications, files, settings/,
  );
  await expect(dialog).toContainText(
    "If your Xila is newer than the build of 30 December 2026, the update replaces it with this older build.",
  );
  // An older build has another partition table, so there is no question about it.
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await checkView(page);
  await update(dialog);
  await expect(
    page.getByRole("heading", {
      name: "The firmware of the WT32-SC01 Plus is updated.",
    }),
  ).toBeFocused();
  await expect(page.getByText("Sign in with your account.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Recovery steps" })).toHaveCount(
    0,
  );
  await expect(page.getByText("Create the first account")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Start Xila" })).toHaveCount(0);
  await checkView(page);
  await expect(
    page.getByRole("link", { name: "Connect a board" }),
  ).toBeVisible();
  // Each event happened, and the page sent no other command.
  expect(await remainingEvents(page)).toEqual([0]);
  expect(errors).toEqual([]);
});

test("a telephone shows the start of the question", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  const dialog = await openUpdate(page, []);
  await expect(dialog.getByRole("heading")).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByText("If your Xila is newer")).toBeInViewport({
    ratio: 1,
  });
  await expect(dialog).toBeFocused();
});

test("a board without a screen gets the date from its release", async ({
  page,
}) => {
  const dialog = await openQuestion(
    page,
    "ESP32 generic board",
    [asked({ vendor: 0x10c4, product: 0xea60, events: [] })],
    { "esp32-generic-update.json": FILES["wt32-sc01-update.json"] ?? "" },
    "Update the firmware",
  );
  await update(dialog);
  await expect(dialog).toContainText(
    /the name of the release that you installed, for example development-[\d-]{10}-\w+\./,
  );
  await expect(dialog).not.toContainText("open Settings");
  await checkView(page);
});

test("a board with another partition table stays as it is", async ({
  page,
}) => {
  const dialog = await openQuestion(
    page,
    "WT32-SC01 Plus",
    [
      asked(updateSession(OTHER, { refused: true })),
      ...readSessions("esp32-s3"),
    ],
    {},
    "Update the firmware",
  );
  await update(dialog);
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("another partition table");
  await expect(alert.locator(".error")).toHaveText(
    /so the page stopped\. Nothing is changed on the board\.$/,
  );
  await expect(alert).toContainText("you selected the correct board");
  await expect(alert).toContainText("This erases your data.");
  await expect(alert).toContainText('read the text under "Update" first');
  await expect(dialog.getByRole("button", { name: "Try again" })).toHaveCount(
    0,
  );
  expect(await remainingEvents(page)).toEqual([0]);
  await checkView(page);
  // The way out is an installation, with its own question.
  await dialog.getByRole("button", { name: "Erase and install" }).click();
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toContainText("You cannot undo this.");
  await expect(
    dialog.getByRole("button", { name: "Erase and install" }),
  ).toBeDisabled();
  expect(await remainingEvents(page)).toEqual([0]);
  await install(dialog, "WT32-SC01 Plus");
  await expect(
    page.getByRole("heading", { name: "Xila is installed" }),
  ).toBeFocused();
  expect(await remainingEvents(page)).toEqual([0, 0]);
});

test("an update shows all ports only when the user asks for them", async ({
  page,
}) => {
  const dialog = await openUpdate(page, [
    null,
    { ...updateSession(EQUAL), busy: true },
    updateSession(EQUAL),
  ]);
  await expect(dialog).not.toContainText("now shows all ports");
  await update(dialog);
  await expect(dialog.getByRole("alert")).toContainText(
    "use Show all ports. Nothing is changed on the board.",
  );
  await dialog.getByRole("button", { name: "Show all ports" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "The browser cannot open the port.",
  );
  await checkView(page);
  // Another failure keeps all ports.
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "is updated" })).toBeFocused();
  expect(await portRequests(page)).toEqual([
    [{ usbVendorId: 0x303a, usbProductId: 0x1001 }],
    [],
    [],
  ]);
});

test("a refused update starts no installation when the user closes the window", async ({
  page,
}) => {
  const dialog = await openUpdate(page, [
    updateSession(OTHER, { refused: true }),
  ]);
  await update(dialog);
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Update the firmware" }),
  ).toBeFocused();
});

test("a partition table that the page cannot read stops the update", async ({
  page,
}) => {
  const dialog = await openUpdate(page, [
    updateSession(FAILED, { refused: true }),
  ]);
  await update(dialog);
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("cannot read the partition table");
  await expect(alert).toContainText("Nothing is changed on the board.");
  expect(await remainingEvents(page)).toEqual([0]);
});

test("an update that stops during the write keeps the data, and can be repeated", async ({
  page,
}) => {
  const session = updateSession(EQUAL);
  // The cable is removed before the board answers to the data.
  const stopped: Session = {
    ...session,
    events: [...session.events.slice(0, -8), { kind: "disconnect" }],
  };
  const dialog = await openUpdate(page, [stopped, updateSession(EQUAL)]);
  await update(dialog);
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("The connection to the board stopped.");
  await expect(alert).toContainText(
    "possibly does not start before an update is complete. Your files are not changed.",
  );
  // Another board is possibly on the port now, so the page asks it again.
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "is updated" })).toBeFocused();
  expect(await remainingEvents(page)).toEqual([0, 0]);
});

test("an update of the Arduino asks for the build date, then for both ports", async ({
  page,
}) => {
  await page.clock.install();
  const dialog = await openQuestion(
    page,
    "Arduino Nano 33 BLE",
    readSessions("nano-33-ble"),
    {},
    "Update the firmware",
  );
  await expect(page.getByText("Nobody has tested this build")).toHaveCount(1);
  await expect(
    page.getByText(
      "For a board that has the Xila of 28 December 2026 or later.",
    ),
  ).toHaveCount(1);
  await expect(dialog).toContainText(
    "built before 28 December 2026, or if you do not know its build date, do not update.",
  );
  await expect(dialog).toContainText(
    "the update would delete the accounts and the files of the board.",
  );
  await expect(dialog).toContainText("has no partition table");
  await expect(dialog).not.toContainText("Your files would stay");
  await expect(
    dialog.getByRole("button", { name: "Update the firmware" }),
  ).toBeDisabled();
  await checkView(page);
  await confirm(dialog);
  // nanoflash waits 15 seconds for a port that the page can already use.
  await expect(
    dialog.getByRole("listitem").filter({ hasText: /^Connect to the board$/ }),
  ).toHaveAttribute("aria-current", "step");
  await page.clock.runFor(16_000);
  await page.clock.resume();
  await expect(dialog).toContainText("now in its boot loader");
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Select the port" }).click();
  await expect(page.getByRole("heading", { name: "is updated" })).toBeFocused();
  // These steps are for a board that keeps the files of an earlier build.
  await expect(page.getByRole("link", { name: "Recovery steps" })).toHaveCount(
    0,
  );
  await expect(
    page.getByText("If Xila asks for a first account"),
  ).toBeVisible();
  // The firmware has no console protocol, so the page cannot connect to it.
  await expect(page.getByText("cannot connect to it")).toBeVisible();
  await expect(page.getByRole("link", { name: "Connect a board" })).toHaveCount(
    0,
  );
  expect(await remainingEvents(page)).toEqual([0, 0]);
});

test("a stopped update of the Arduino does not promise that the files stay", async ({
  page,
}) => {
  await page.clock.install();
  const [application, loader] = readSessions("nano-33-ble");
  if (!application || !loader) throw new Error("no session");
  // The cable is removed in the middle of the write.
  const events = [
    ...loader.events.slice(0, 11),
    { kind: "disconnect" } as const,
  ];
  const dialog = await openQuestion(
    page,
    "Arduino Nano 33 BLE",
    [application, { ...loader, events }],
    {},
    "Update the firmware",
  );
  await confirm(dialog);
  await expect(
    dialog.getByRole("listitem").filter({ hasText: /^Connect to the board$/ }),
  ).toHaveAttribute("aria-current", "step");
  await page.clock.runFor(16_000);
  await page.clock.resume();
  await dialog.getByRole("button", { name: "Select the port" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "The files stay only if the board had the build of 28 December 2026 or later.",
  );
});

test("the view shows what each way changes", async ({ page }) => {
  await page.goto("/#firmware");
  const button = page.getByRole("button", { name: "Update the firmware" });
  await page.getByRole("radio", { name: "WT32-SC01 Plus" }).check();
  await expect(button).toBeVisible();
  await expect(page.getByText(DATA, { exact: true })).toHaveCount(2);
  // The user reads this before the start: the page refuses these boards.
  await expect(
    page.getByText("only a board with Xila from 30 December 2026 or later"),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Migration from layout revision 2" }),
  ).toHaveAttribute(
    "href",
    /^https:\/\/github\.com\/xila-project\/platforms\/.*README\.md#/,
  );
  await checkView(page);
});
