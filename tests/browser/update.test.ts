import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  portRequests,
  readSessions,
  remainingEvents,
  type Session,
} from "./false_serial.ts";
import { checkView, collectErrors } from "./helpers.ts";
import {
  digestAnswer,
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
  openQuestion(page, "WT32-SC01 Plus", sessions, {}, "Update the firmware");

async function update(dialog: Locator) {
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Update the firmware" }).click();
}

test("an update writes the firmware on a board with the same partition table", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const dialog = await openUpdate(page, [updateSession(EQUAL)]);
  await expect(dialog).toHaveAccessibleDescription(
    /^If the Xila on your board was built before 28 December 2026, or if you do not know its build date, do not update.*Replaced.*the firmware.*Stays.*accounts, applications, files, settings/,
  );
  await expect(dialog).toContainText("open Settings, then About");
  await expect(dialog).toContainText(
    "If your Xila is newer than the build of 28 December 2026, the update replaces it with this older build.",
  );
  const button = dialog.getByRole("button", { name: "Update the firmware" });
  // The page cannot see the build of the board, so the user must confirm it.
  await expect(button).toBeDisabled();
  await checkView(page);
  const condition = dialog.getByRole("checkbox", {
    name: "The build date of my board is 28 December 2026 or later.",
  });
  await condition.check();
  await expect(button).toBeEnabled();
  await condition.uncheck();
  await expect(button).toBeDisabled();
  await condition.check();
  await button.click();
  await expect(
    page.getByRole("heading", {
      name: "The firmware of the WT32-SC01 Plus is updated.",
    }),
  ).toBeFocused();
  await expect(page.getByText("Sign in with your account.")).toBeVisible();
  // "Install" on this page would erase the files that the user wants to keep.
  await expect(page.getByText("Do not use Erase and install")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Recovery steps" }),
  ).toHaveAttribute(
    "href",
    "https://www.xila.dev/how-to/install-on-a-board/#xila-does-not-start-after-an-update",
  );
  await expect(page.getByText("Create the first account")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Start Xila" })).toHaveCount(0);
  await checkView(page);
  // Each event happened, and the page sent no other command.
  expect(await remainingEvents(page)).toEqual([0]);
  expect(errors).toEqual([]);
});

test("a telephone shows the start of the question", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  const dialog = await openUpdate(page, []);
  await expect(dialog.getByRole("heading")).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByText("do not update.")).toBeInViewport({ ratio: 1 });
  await expect(dialog).toBeFocused();
});

test("a board without a screen gets the date from its release", async ({
  page,
}) => {
  const board = "ESP32 generic board";
  const dialog = await openQuestion(page, board, [], {}, "Update the firmware");
  await expect(dialog).toContainText(
    /the name of the release that you installed, for example development-[\d-]{10}-\w+\./,
  );
  await expect(dialog).not.toContainText("open Settings");
  await checkView(page);
});

test("a board with another partition table stays as it is", async ({
  page,
}) => {
  const dialog = await openUpdate(page, [
    updateSession(OTHER, { refused: true }),
    ...readSessions("esp32-s3"),
  ]);
  await update(dialog);
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("another partition table");
  await expect(alert.locator(".error")).toHaveText(
    /so the page stopped\. Nothing is changed on the board\.$/,
  );
  await expect(alert).toContainText("you selected the correct board");
  await expect(alert).toContainText("This erases your data.");
  await expect(alert).toContainText("copy the complete flash memory first");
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
  // The page asks its question again, before each way to continue.
  await dialog.getByRole("button", { name: "Show all ports" }).click();
  await expect(dialog).toBeFocused();
  await expect(dialog).toContainText("The browser now shows all ports.");
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();
  await checkView(page);
  await update(dialog);
  // Another failure keeps all ports, and the question comes again.
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(dialog).toContainText("The browser now shows all ports.");
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();
  await update(dialog);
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
  await expect(page.locator("dialog")).toHaveCount(0);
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
  // Another board is possibly on the port now, so the page asks again.
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(dialog).toBeFocused();
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();
  expect(await remainingEvents(page)).toEqual([0]);
  await update(dialog);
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
  await update(dialog);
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
  await update(dialog);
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
  await checkView(page);
  // The notes about an installation are not above the update.
  const place = async (locator: Locator) => (await locator.boundingBox())?.y;
  expect(await place(page.getByText("old password hashes"))).toBeGreaterThan(
    (await place(button)) ?? Infinity,
  );
});
