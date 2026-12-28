import { createHash } from "node:crypto";
import fs from "node:fs";

import { expect, test, type Locator, type Page } from "@playwright/test";

import { BOARDS } from "../../src/firmware/boards.ts";
import { hasUpdate, manifestAddress } from "../../src/firmware/release.ts";
import {
  readSessions,
  remainingEvents,
  useSessions,
  type Session,
} from "./false_serial.ts";
import { checkView, collectErrors } from "./helpers.ts";
import {
  install,
  openQuestion,
  partitionTable,
  updateSession,
} from "./installation.ts";

/** The answer of the ROM loader with the MD5 digest of a part of the flash memory. */
function digestOf(content: Buffer): number[] {
  const digest = createHash("md5").update(content).digest("hex");
  const head = [0xc0, 0x01, 0x13, 0x24, 0x00, 0, 0, 0, 0];
  return [...head, ...Buffer.from(digest), 0, 0, 0, 0, 0xc0];
}
const EQUAL = digestOf(partitionTable());
const OTHER = digestOf(Buffer.alloc(224, 0xff));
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
    /Replaced.*the firmware.*Stays.*accounts, applications, files, settings/,
  );
  await expect(dialog).toContainText("open Settings, then About");
  const button = dialog.getByRole("button", { name: "Update the firmware" });
  // The page cannot see the build of the board, so the user must confirm it.
  await expect(button).toBeDisabled();
  await checkView(page);
  await dialog
    .getByRole("checkbox", {
      name: "The build date of my board is 28 December 2026 or later.",
    })
    .check();
  await button.click();
  await expect(
    page.getByRole("heading", {
      name: "The firmware of the WT32-SC01 Plus is updated.",
    }),
  ).toBeFocused();
  await expect(page.getByText("Sign in with your account.")).toBeVisible();
  await expect(page.getByText("Create the first account")).toHaveCount(0);
  await checkView(page);
  // Each event happened, and the page sent no other command.
  expect(await remainingEvents(page)).toEqual([0]);
  expect(errors).toEqual([]);
});

test("a telephone shows the start of the question", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  const dialog = await openUpdate(page, []);
  await expect(dialog.getByRole("heading")).toBeInViewport({ ratio: 1 });
  await expect(dialog).toBeFocused();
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
  await expect(alert).toContainText("Nothing is changed on the board.");
  await expect(alert).toContainText("This erases your data.");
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
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "is updated" })).toBeFocused();
  expect(await remainingEvents(page)).toEqual([0, 0]);
});

test("the view shows what each way changes, and no update without a partition table", async ({
  page,
}) => {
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
  await page.getByRole("radio", { name: "Arduino Nano 33 BLE" }).check();
  await expect(button).toHaveCount(0);
  await expect(page.getByText("has no partition table")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Erase and install" }),
  ).toBeVisible();
});

test("nanoflash accepts the update files of each board", async ({ page }) => {
  // The cable is removed at the first contact, after the checks of the files.
  const boards = BOARDS.filter(hasUpdate);
  const lost = boards.map((board): Session => {
    const file = `../../public/${manifestAddress(board, "update")}`;
    const text = fs.readFileSync(new URL(file, import.meta.url), "utf8");
    const { board: entries } = JSON.parse(text) as {
      board: { "application-devices"?: Omit<Session, "events">[] }[];
    };
    const bridge = { vendor: 0x10c4, product: 0xea60 };
    const device = entries[0]?.["application-devices"]?.[0] ?? bridge;
    return { ...device, events: [{ kind: "disconnect" }] };
  });
  await page.clock.install();
  await useSessions(page, lost);
  await page.goto("/#firmware");
  for (const { name, chipName, storageSince } of boards) {
    await page.getByRole("radio", { name: `${name} ${chipName}` }).check();
    await page.getByRole("button", { name: "Update the firmware" }).click();
    const dialog = page.getByRole("dialog");
    // The table shows the build of the other boards.
    const condition = dialog.getByRole("checkbox");
    await expect(condition).toHaveCount(storageSince ? 1 : 0);
    if (storageSince) await condition.check();
    await dialog.getByRole("button", { name: "Update the firmware" }).click();
    await expect(async () => {
      await page.clock.runFor(5000);
      await expect(dialog).toContainText(
        /connection to the board stopped.*Nothing is changed/,
        { timeout: 500 },
      );
    }).toPass({ timeout: 20_000 });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});
