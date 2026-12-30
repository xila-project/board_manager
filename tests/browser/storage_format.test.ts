import { expect, test, type Page } from "@playwright/test";

import {
  createFalseBoard,
  type FalseBoardOptions,
} from "../console/false_board.ts";
import {
  portRequests,
  remainingEvents,
  useSessions,
  type Session,
} from "./false_serial.ts";
import { checkView, collectErrors } from "./helpers.ts";
import {
  digestAnswer,
  FILES,
  partitionTable,
  updateSession,
} from "./installation.ts";

const SAME = { identity: { board: "wt32-sc01-plus", storageFormat: 1 } };
const OTHER = { identity: { board: "wt32-sc01-plus", storageFormat: 2 } };
const OLDER = { identity: { board: "wt32-sc01" } };

const session = () => updateSession(digestAnswer(partitionTable()));

/**
 * Opens the question of an update. The firmware of the board answers when the
 * page opens the port for the first time, and its boot loader after that.
 */
async function openUpdate(
  page: Page,
  board: FalseBoardOptions,
  sessions: readonly Session[] = [session()],
  name = "WT32-SC01 Plus",
) {
  await useSessions(page, sessions);
  await page.addInitScript(`{
    const bootLoader = navigator.serial;
    const createFalseBoard = ${createFalseBoard.toString()};
    const requestPort = async (options) => {
      const second = await bootLoader.requestPort(options);
      const { serial, controls } = createFalseBoard(${JSON.stringify(board)});
      const first = await serial.requestPort();
      window.board = controls;
      let port;
      return {
        get readable() { return port.readable; },
        get writable() { return port.writable; },
        getInfo: () => second.getInfo(),
        open(settings) {
          port = port ? second : first;
          return port.open(settings);
        },
        close: () => port.close(),
        setSignals: (signals) => port.setSignals(signals),
      };
    };
    const value = Object.assign(new EventTarget(), {
      requestPort,
      getPorts: () => bootLoader.getPorts(),
    });
    Object.defineProperty(navigator, "serial", { value });
  }`);
  await page.route("**/boards/*/*", (route) => {
    const body = FILES[route.request().url().split("/").at(-1) ?? ""];
    return body === undefined ? route.abort() : route.fulfill({ body });
  });
  await page.goto("/#firmware");
  await page.getByRole("radio", { name }).check();
  await page.getByRole("button", { name: "Update the firmware" }).click();
  return page.getByRole("dialog");
}

const update = { name: "Update the firmware" };
const result = (page: Page) =>
  page.getByRole("heading", { name: "is updated" });

test("a board with the storage format of the release is updated without a question about its build", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const dialog = await openUpdate(page, SAME);
  await expect(dialog).not.toContainText("was built before");
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await checkView(page);
  await dialog.getByRole("button", update).click();
  await expect(result(page)).toBeFocused();
  expect(await remainingEvents(page)).toEqual([0]);
  expect(errors).toEqual([]);
});

test("a board with another storage format is not changed", async ({ page }) => {
  const dialog = await openUpdate(page, OTHER);
  await dialog.getByRole("button", update).click();
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText(
    "has another storage format than the Xila on your board, so it cannot read the storage. The page stopped. Nothing is changed on the board.",
  );
  await expect(alert).toContainText("This erases your data.");
  await checkView(page);
  // The page did not open the port for a write.
  expect(await remainingEvents(page)).toEqual([session().events.length]);
  await dialog.getByRole("button", { name: "Erase and install" }).click();
  await expect(dialog).toContainText("You cannot undo this.");
});

test("a board without a storage format needs the answer of the user", async ({
  page,
}) => {
  const board = "wt32-sc01";
  const session = updateSession(digestAnswer(partitionTable(board)), { board });
  const dialog = await openUpdate(page, OLDER, [session], "WT32-SC01 ESP32");
  await expect(dialog).not.toContainText("was built before");
  await dialog.getByRole("button", update).click();
  await expect(dialog.getByRole("alert")).toContainText(
    /did not say which storage format it has\. Nothing is changed yet\..*was built before 28 December 2026.*open Settings, then About/,
  );
  await expect(dialog).toBeFocused();
  const button = dialog.getByRole("button", update);
  // The page cannot see the build of the board, so the user must confirm it.
  await expect(button).toBeDisabled();
  await checkView(page);
  expect(await remainingEvents(page)).toEqual([session.events.length]);
  const condition = dialog.getByRole("checkbox", {
    name: "The build date of my board is 28 December 2026 or later.",
  });
  await condition.check();
  await expect(button).toBeEnabled();
  await condition.uncheck();
  await expect(button).toBeDisabled();
  await condition.check();
  await button.click();
  await expect(result(page)).toBeFocused();
  // "Install" on this page would erase the files that the user wants to keep.
  await expect(page.getByText("Do not use Erase and install")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Recovery steps" }),
  ).toHaveAttribute(
    "href",
    "https://www.xila.dev/how-to/install-on-a-board/#xila-does-not-start-after-an-update",
  );
  await checkView(page);
  // The user selected the port one time.
  expect(await portRequests(page)).toHaveLength(1);
  expect(await remainingEvents(page)).toEqual([0]);
});

test("the wait for the answer of a board shows its reason, and no bar", async ({
  page,
}) => {
  const dialog = await openUpdate(page, { ...OLDER, startTime: 3_600_000 });
  await dialog.getByRole("button", update).click();
  await expect(dialog.getByRole("listitem").first()).toHaveText(
    /An older Xila does not answer, so this can take 40 seconds$/,
  );
  await expect(dialog.getByRole("progressbar")).toHaveCount(0);
  await checkView(page);
});

test("after a failure, the page asks the board again", async ({ page }) => {
  const busy = { ...session(), busy: true };
  const dialog = await openUpdate(page, SAME, [busy, session()]);
  await dialog.getByRole("button", update).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Nothing is changed on the board.",
  );
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(result(page)).toBeFocused();
  expect(await portRequests(page)).toHaveLength(2);
});

test("a port that another program uses gives no question", async ({ page }) => {
  const dialog = await openUpdate(page, { ...SAME, busy: true });
  await dialog.getByRole("button", update).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "The browser cannot open the port.",
  );
});
