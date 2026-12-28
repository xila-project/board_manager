import fs from "node:fs";

import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  readSessions,
  remainingEvents,
  useSessions,
  type Session,
} from "./false_serial.ts";
import { BOARDS } from "../../src/firmware/boards.ts";
import { manifestAddress } from "../../src/firmware/release.ts";
import { checkView, collectErrors } from "./helpers.ts";

// The images of the recorded sessions of nanoflash.
const APPLICATION = Buffer.from(
  Array.from({ length: 8192 }, (_, index) => (index * 7) % 256),
);
const BOOTLOADER = Buffer.from(
  Array.from({ length: 4096 }, (_, index) => index % 251),
);

const FILES: Record<string, Buffer | string> = {
  "wt32-sc01-plus-install.json": JSON.stringify({
    board: [
      {
        identifier: "wt32-sc01-plus",
        protocol: "espressif",
        chip: "esp32-s3",
        layout: "espressif.toml",
        reset: "espressif-usb-serial-jtag",
        "application-devices": [{ vendor: 0x303a, product: 0x1001 }],
        image: [
          { partition: "bootloader", path: "bootloader.bin" },
          { partition: "application", path: "application.bin" },
        ],
      },
    ],
  }),
  "nano-33-ble-install.json": JSON.stringify({
    board: [
      {
        identifier: "nano-33-ble",
        protocol: "samba",
        chip: "nrf52840",
        layout: "arduino.toml",
        reset: "touch-1200",
        "application-devices": [{ vendor: 0x2341, product: 0x805a }],
        "bootloader-devices": [{ vendor: 0x2341, product: 0x005a }],
        image: [{ partition: "application", path: "application.bin" }],
      },
    ],
  }),
  "bootloader.bin": BOOTLOADER,
  "application.bin": APPLICATION,
  "espressif.toml": `[flash]
size = "8 MiB"
alignment = "4 KiB"
base-address = 0x0
[[partition]]
name = "bootloader"
role = "bootloader"
offset = 0x0
size = "32 KiB"
[[partition]]
name = "partition-table"
role = "partition-table"
offset = 0x8000
size = "4 KiB"
[[partition]]
name = "nvs"
role = "custom"
size = "24 KiB"
espressif = { type = "data", subtype = "nvs" }
[[partition]]
name = "otadata"
role = "custom"
size = "8 KiB"
espressif = { type = "data", subtype = "ota" }
[[partition]]
name = "application"
role = "firmware"
size = "1 MiB"
alignment = "64 KiB"
[[partition]]
name = "ota-0"
role = "update"
slot = 0
size = "1 MiB"
alignment = "64 KiB"
[[partition]]
name = "ota-1"
role = "update"
slot = 1
size = "1 MiB"
alignment = "64 KiB"
[[partition]]
name = "storage"
role = "storage"
filesystem = "littlefs"
size = "remaining"
`,
  "arduino.toml": `[flash]
size = "1 MiB"
base-address = 0x0
[[partition]]
name = "bootloader"
role = "bootloader"
offset = 0x0
size = 0x10000
[[partition]]
name = "application"
role = "firmware"
size = "remaining"
[[partition]]
name = "storage"
role = "storage"
offset = 0xF0000
size = "64 KiB"
`,
};

const MISSING = "missing";

/** The recorded session for the WT32-SC01 Plus. */
function recordedSession(): Session {
  const [session] = readSessions("esp32-s3");
  if (session === undefined) throw new Error("no session");
  return session;
}

/** The same session with a lost connection in place of its last events. */
function stoppedSession(missing: number): Session {
  const session = recordedSession();
  return {
    ...session,
    events: [...session.events.slice(0, -missing), { kind: "disconnect" }],
  };
}

/** Types the name of the board, then starts the installation. */
async function install(dialog: Locator, board: string) {
  await dialog.getByRole("textbox").fill(board);
  await dialog.getByRole("button", { name: "Erase and install" }).click();
}

/** Opens the question of one board, with small files in place of the release. */
async function openQuestion(
  page: Page,
  board: string,
  sessions: readonly (Session | null)[],
  changes: Record<string, Buffer | string> = {},
) {
  await useSessions(page, sessions);
  await page.route("**/boards/*/*", (route) => {
    const name = route.request().url().split("/").at(-1) ?? "";
    const body = changes[name] ?? FILES[name];
    return body === undefined
      ? route.abort()
      : route.fulfill(body === MISSING ? { status: 404 } : { body });
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Install Xila" }).click();
  await page.getByRole("radio", { name: board }).first().check();
  await page.getByRole("button", { name: "Erase and install" }).click();
  return page.getByRole("dialog");
}

test("the view is accessible at each width in both themes", async ({
  page,
}) => {
  const addresses: string[] = [];
  page.on("request", (request) => addresses.push(request.url()));
  await useSessions(page, []);
  await page.goto("/#firmware");
  await checkView(page);
  await page.getByRole("radio", { name: "ESP32-C3 generic board" }).check();
  await checkView(page);
  // Only the question of an installation loads nanoflash and its files.
  expect(addresses.filter((url) => /nanoflash|boards/.test(url))).toEqual([]);
});

test("an installation needs the name of the board, then writes each file", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const dialog = await openQuestion(
    page,
    "WT32-SC01 Plus",
    readSessions("esp32-s3"),
  );
  const button = dialog.getByRole("button", { name: "Erase and install" });
  await expect(dialog).toHaveAccessibleDescription(
    /accounts, applications, files, settings.*You cannot undo this/,
  );
  await expect(dialog).toContainText("USB JTAG/serial debug unit");
  // A telephone shows the complete question, with both buttons.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeInViewport({
    ratio: 1,
  });
  await expect(button).toBeDisabled();
  const color = () =>
    button.evaluate((button) => getComputedStyle(button).backgroundColor);
  const disabled = await color();
  await checkView(page);
  const name = dialog.getByRole("textbox");
  await name.fill("WT32-SC01");
  await expect(button).toBeDisabled();
  await name.press("Enter");
  await expect(button).toBeVisible();
  await name.fill("WT32-SC01 Plus");
  expect(await color()).not.toBe(disabled);
  await name.press("Enter");
  // A screen reader reads the result, because its title has the focus.
  await expect(
    page.getByRole("heading", {
      name: "Xila is installed on the WT32-SC01 Plus.",
    }),
  ).toBeFocused();
  await expect(page.getByText("Press its reset button")).toHaveCount(0);
  await checkView(page);
  await expect(dialog).toHaveCount(0);
  expect(await remainingEvents(page)).toEqual([0]);
  expect(errors).toEqual([]);
});

test("a board with another port in its boot loader needs a second selection", async ({
  page,
}) => {
  await page.clock.install();
  const dialog = await openQuestion(
    page,
    "Arduino Nano 33 BLE",
    readSessions("nano-33-ble"),
  );
  await install(dialog, "arduino nano 33 ble");
  // nanoflash first waits 15 seconds for a port that the page can already use.
  await expect(dialog.getByRole("listitem").nth(1)).toHaveAttribute(
    "aria-current",
    "step",
  );
  await page.clock.runFor(16_000);
  await page.clock.resume();
  await expect(dialog).toContainText("now in its boot loader");
  await expect(dialog).toContainText("to cancel, press the reset button");
  await checkView(page);
  await dialog.getByRole("button", { name: "Select the port" }).click();
  await expect(
    page.getByText("Xila is installed on the Arduino Nano 33 BLE."),
  ).toBeVisible();
  expect(await remainingEvents(page)).toEqual([0, 0]);
});

test("a failure tells whether the board changed", async ({ page }) => {
  const dialog = await openQuestion(page, "WT32-SC01 Plus", [
    null,
    stoppedSession(20),
  ]);
  await install(dialog, "WT32-SC01 Plus");
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("No port is selected.");
  await expect(alert).toContainText("Nothing is changed on the board.");
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(alert).toContainText("The connection to the board stopped.");
  await expect(alert).toContainText("possibly does not start");
  await checkView(page);
});

test("a port that another program uses has its own text", async ({ page }) => {
  const session = recordedSession();
  const dialog = await openQuestion(page, "WT32-SC01 Plus", [
    { ...session, busy: true },
  ]);
  await install(dialog, "WT32-SC01 Plus");
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("Close each program that uses it");
  await expect(alert).toContainText("Nothing is changed on the board.");
});

const wrongDigest = JSON.stringify({
  board: [
    {
      identifier: "wt32-sc01-plus",
      protocol: "espressif",
      chip: "esp32-s3",
      layout: "espressif.toml",
      reset: "espressif-usb-serial-jtag",
      "application-devices": [{ vendor: 0x303a, product: 0x1001 }],
      image: [
        {
          partition: "bootloader",
          path: "bootloader.bin",
          sha256: "0".repeat(64),
        },
      ],
    },
  ],
});
for (const [name, changes, message] of [
  ["the layout is missing", { "espressif.toml": MISSING }, "cannot download"],
  [
    "a digest is wrong",
    { "wt32-sc01-plus-install.json": wrongDigest },
    "A downloaded file is not correct",
  ],
] as const)
  test(`nothing changes when ${name}`, async ({ page }) => {
    const dialog = await openQuestion(
      page,
      "WT32-SC01 Plus",
      readSessions("esp32-s3"),
      changes,
    );
    await install(dialog, "WT32-SC01 Plus");
    const alert = dialog.getByRole("alert");
    await expect(alert).toContainText(message);
    await expect(alert).toContainText("Nothing is changed on the board.");
  });

test("nothing changes on a board with another chip", async ({ page }) => {
  const manifest = String(FILES["wt32-sc01-plus-install.json"]);
  const dialog = await openQuestion(
    page,
    "WT32-SC01 Plus",
    readSessions("esp32-s3"),
    {
      "wt32-sc01-plus-install.json": manifest.replace("esp32-s3", "esp32-c3"),
    },
  );
  await install(dialog, "WT32-SC01 Plus");
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("has another chip");
  await expect(alert).toContainText("Nothing is changed on the board.");
});

test("the Back button and a closed tab do not hide a write", async ({
  page,
}) => {
  const session = recordedSession();
  // The board stops to answer in the middle of the write.
  const silent = { ...session, events: session.events.slice(0, -14) };
  const dialog = await openQuestion(page, "WT32-SC01 Plus", [silent]);
  await install(dialog, "WT32-SC01 Plus");
  await expect(dialog.getByRole("status")).toHaveText(
    "Erase the board and write the files",
  );
  await page.goBack();
  await expect(dialog.getByRole("progressbar")).toBeVisible();
  await expect(page).toHaveURL(/#firmware$/);
  const question = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  expect((await question).type()).toBe("beforeunload");
  await (await question).dismiss();
  await expect(dialog.getByRole("progressbar")).toBeVisible();
});

test("a failed installation removes the result of an earlier one", async ({
  page,
}) => {
  const dialog = await openQuestion(page, "WT32-SC01 Plus", [
    ...readSessions("esp32-s3"),
    stoppedSession(20),
  ]);
  await install(dialog, "WT32-SC01 Plus");
  const result = page.getByText("Xila is installed on the WT32-SC01 Plus.");
  await expect(result).toBeVisible();
  await page.getByRole("button", { name: "Erase and install" }).click();
  await install(dialog, "WT32-SC01 Plus");
  await expect(dialog.getByRole("alert")).toContainText("does not start");
  await dialog.getByRole("button", { name: "Close" }).click();
  // The element leaves the page together with the drawing of the result.
  await expect(page.locator("dialog")).toHaveCount(0);
  await expect(result).toHaveCount(0);
});

test("a failure of the restart is a complete installation", async ({
  page,
}) => {
  const session = recordedSession();
  // The port refuses the last signals, which restart the board.
  const refused = { ...session, events: session.events.slice(0, -2) };
  const dialog = await openQuestion(page, "WT32-SC01 Plus", [refused]);
  await install(dialog, "WT32-SC01 Plus");
  await expect(
    page.getByRole("heading", { name: "Xila is installed" }),
  ).toBeFocused();
  await expect(page.getByText("Press its reset button.")).toBeVisible();
});

test("only a board with a microSD card keeps the files on a card", async ({
  page,
}) => {
  await page.goto("/#firmware");
  const card = page.getByText("the files on a microSD card");
  await page.getByRole("radio", { name: "WT32-SC01 Plus" }).check();
  await expect(card).toBeVisible();
  await expect(page.getByRole("link", { name: "1fca2bf7b8" })).toHaveAttribute(
    "href",
    /platforms\/releases\/tag\/development-/,
  );
  await page.getByRole("radio", { name: "WT32-SC01 ESP32" }).check();
  await expect(card).toHaveCount(0);
  await expect(page.getByText("none of your data")).toBeVisible();
});

test("nanoflash accepts the release files of each board", async ({ page }) => {
  // The cable is removed at the first contact, after the checks of the files.
  const lost = BOARDS.map((board): Session => {
    const file = `../../public/${manifestAddress(board)}`;
    const text = fs.readFileSync(new URL(file, import.meta.url), "utf8");
    const { board: boards } = JSON.parse(text) as {
      board: { "application-devices"?: Omit<Session, "events">[] }[];
    };
    // A generic board has a USB-to-UART bridge.
    const bridge = { vendor: 0x10c4, product: 0xea60 };
    const device = boards[0]?.["application-devices"]?.[0] ?? bridge;
    return { ...device, events: [{ kind: "disconnect" }] };
  });
  await page.clock.install();
  await useSessions(page, lost);
  await page.goto("/#firmware");
  for (const { name, chipName, identifier } of BOARDS) {
    await page.getByRole("radio", { name: `${name} ${chipName}` }).check();
    await page.getByRole("button", { name: "Erase and install" }).click();
    const dialog = page.getByRole("dialog");
    await install(dialog, name);
    const message =
      identifier === "nano-33-ble"
        ? "now in its boot loader"
        : /connection to the board stopped.*Nothing is changed/;
    await expect(async () => {
      await page.clock.runFor(5000);
      await expect(dialog).toContainText(message, { timeout: 500 });
    }).toPass({ timeout: 20_000 });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});

test("a browser without Web Serial shows no button for an installation", async ({
  page,
}) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as { serial?: unknown }).serial;
  });
  await page.goto("/#firmware");
  await page.getByRole("radio", { name: "WT32-SC01 Plus" }).check();
  await expect(page.getByText("cannot open a USB port")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Erase and install" }),
  ).toHaveCount(0);
});
