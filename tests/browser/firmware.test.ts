import { expect, test, type Page } from "@playwright/test";

import {
  readSessions,
  remainingEvents,
  useSessions,
  type Session,
} from "./false_serial.ts";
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

/** Opens the question of one board, with small files in place of the release. */
async function openQuestion(
  page: Page,
  board: string,
  sessions: readonly (Session | null)[],
) {
  await useSessions(page, sessions);
  await page.route("**/boards/*/*", (route) => {
    const body = FILES[route.request().url().split("/").at(-1) ?? ""];
    return body === undefined ? route.abort() : route.fulfill({ body });
  });
  await page.goto("/#firmware");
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
  const install = dialog.getByRole("button", { name: "Erase and install" });
  await expect(dialog).toContainText("accounts, applications, files, settings");
  await expect(install).toBeDisabled();
  const color = () =>
    install.evaluate((button) => getComputedStyle(button).backgroundColor);
  const disabled = await color();
  await checkView(page);
  await dialog.getByRole("textbox").fill("WT32-SC01");
  await expect(install).toBeDisabled();
  await dialog.getByRole("textbox").fill("WT32-SC01 Plus");
  expect(await color()).not.toBe(disabled);
  await install.click();
  await expect(
    page.getByText("Xila is installed on the WT32-SC01 Plus."),
  ).toBeVisible();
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
  await dialog.getByRole("textbox").fill("arduino nano 33 ble");
  await dialog.getByRole("button", { name: "Erase and install" }).click();
  // nanoflash first waits 15 seconds for a port that the page can already use.
  await expect(dialog.getByRole("listitem").nth(1)).toHaveAttribute(
    "aria-current",
    "step",
  );
  await page.clock.runFor(16_000);
  await page.clock.resume();
  await expect(dialog).toContainText("now in its boot loader");
  await checkView(page);
  await dialog.getByRole("button", { name: "Select the port" }).click();
  await expect(
    page.getByText("Xila is installed on the Arduino Nano 33 BLE."),
  ).toBeVisible();
  expect(await remainingEvents(page)).toEqual([0, 0]);
});

test("a failure tells whether the board changed", async ({ page }) => {
  const [session] = readSessions("esp32-s3");
  if (session === undefined) throw new Error("no session");
  // The connection stops in the middle of the write.
  const events = session.events.slice(0, -20);
  const stopped = {
    ...session,
    events: [...events, { kind: "disconnect" } as const],
  };
  const dialog = await openQuestion(page, "WT32-SC01 Plus", [null, stopped]);
  await dialog.getByRole("textbox").fill("WT32-SC01 Plus");
  await dialog.getByRole("button", { name: "Erase and install" }).click();
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("No port is selected.");
  await expect(alert).toContainText("Nothing is changed on the board.");
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(alert).toContainText("The connection to the board stopped.");
  await expect(alert).toContainText("possibly does not start");
  await checkView(page);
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
