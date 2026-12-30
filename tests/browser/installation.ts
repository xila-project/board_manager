import { createHash } from "node:crypto";

import type { Locator, Page } from "@playwright/test";

import { RELEASE } from "../../src/firmware/release.ts";
import { readSessions, useSessions, type Session } from "./false_serial.ts";

// The images of the recorded sessions of nanoflash.
const APPLICATION = Buffer.from(
  Array.from({ length: 8192 }, (_, index) => (index * 7) % 256),
);
const BOOTLOADER = Buffer.from(
  Array.from({ length: 4096 }, (_, index) => index % 251),
);

/** The partition update-state, which an update erases. */
const SELECTION = { offset: 0x11000, size: 0x2000 };

const NANO_MANIFEST = JSON.stringify({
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
});

export const FILES: Record<string, Buffer | string> = {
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
  "wt32-sc01-plus-update.json": JSON.stringify({
    board: [
      {
        identifier: "wt32-sc01-plus",
        protocol: "espressif",
        chip: "esp32-s3",
        reset: "espressif-usb-serial-jtag",
        "application-devices": [{ vendor: 0x303a, product: 0x1001 }],
        erase: [SELECTION],
        image: [{ offset: 0x20000, path: "application.bin" }],
      },
    ],
  }),
  // The recorded session is the one of an ESP32-S3, so this board has its chip.
  "wt32-sc01-update.json": JSON.stringify({
    board: [
      {
        identifier: "wt32-sc01",
        protocol: "espressif",
        chip: "esp32-s3",
        reset: "espressif-usb-serial-jtag",
        "application-devices": [{ vendor: 0x303a, product: 0x1001 }],
        erase: [SELECTION],
        image: [{ offset: 0x20000, path: "application.bin" }],
      },
    ],
  }),
  // Both write the same file, because the recorded session has one image.
  "nano-33-ble-install.json": NANO_MANIFEST,
  "nano-33-ble-update.json": NANO_MANIFEST,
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

export const MISSING = "missing";

/** The recorded session for the WT32-SC01 Plus. */
export function recordedSession(): Session {
  const [session] = readSessions("esp32-s3");
  if (session === undefined) throw new Error("no session");
  return session;
}

/** The same session with a lost connection in place of its last events. */
export function stoppedSession(missing: number): Session {
  const session = recordedSession();
  return {
    ...session,
    events: [...session.events.slice(0, -missing), { kind: "disconnect" }],
  };
}

/** Types the name of the board, then starts the installation. */
export async function install(dialog: Locator, board: string) {
  await dialog.getByRole("textbox").fill(board);
  await dialog.getByRole("button", { name: "Erase and install" }).click();
}

/** Plays the sessions, with small files in place of the release. */
export async function useRelease(
  page: Page,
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
}

/** Opens the question of one board. */
export async function openQuestion(
  page: Page,
  board: string,
  sessions: readonly (Session | null)[],
  changes: Record<string, Buffer | string> = {},
  action: "Erase and install" | "Update the firmware" = "Erase and install",
) {
  await useRelease(page, sessions, changes);
  await page.goto("/");
  await page.getByRole("link", { name: "Install or update Xila" }).click();
  // The label has the chip after the name: "WT32-SC01" starts two labels.
  await page
    .getByRole("radio", { name: RegExp(`^${board} ?(ESP|nRF)`) })
    .check();
  await page.getByRole("button", { name: action }).click();
  return page.getByRole("dialog");
}

const COMMAND = { begin: 0x10, digest: 0x13 };
type Events = Session["events"];

/** The ROM loader did the erase. */
const ERASED = [0xc0, 1, 2, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xc0];

/** The places of a command of the ROM loader in the events of a session. */
function placesOf(events: Events, command: number): number[] {
  return events.flatMap((event, index) =>
    event.kind === "host" && event.tokens[2] === command ? [index] : [],
  );
}

const little = (value: number) =>
  [0, 8, 16, 24].map((shift) => (value >> shift) & 0xff);

/** The bytes that a board of the release has as its partition table. */
export function partitionTable(board = "wt32-sc01-plus"): Buffer {
  const rows = RELEASE.updates[board]?.partitionTable?.rows ?? [];
  return Buffer.concat([
    Buffer.from(rows.join(""), "hex"),
    Buffer.alloc(32, 255),
  ]);
}

/**
 * The session of an update. It has the parts of the recorded installation: the
 * connection, the write of the application and the restart. `answer` is the
 * answer to the request for the digest of the partition table. A board that is
 * refused gets the restart directly.
 */
export function updateSession(
  answer: readonly number[],
  { refused = false, board = "wt32-sc01-plus" } = {},
): Session {
  const session = recordedSession();
  const { events } = session;
  const [firstWrite] = placesOf(events, COMMAND.begin);
  const write = placesOf(events, COMMAND.begin).at(-1);
  const check = placesOf(events, COMMAND.digest).at(-1);
  if (firstWrite === undefined || write === undefined || check === undefined)
    throw new Error("the session has no write");
  /** The request for the digest of a part of the flash memory. */
  const digest = (offset: number, size: number) => [
    ...[0xc0, 0x00, 0x13, 0x10, 0x00, 0, 0, 0, 0],
    ...little(offset),
    ...little(size),
    ...Array.from({ length: 8 }, () => 0),
    0xc0,
  ];
  const erase = [
    ...[0xc0, 0x00, 0x02, 0x14, 0x00, 0, 0, 0, 0],
    ...little(SELECTION.size),
    ...little(0),
    ...little(0x400),
    ...little(SELECTION.offset),
    ...little(0),
    0xc0,
  ];
  return {
    ...session,
    events: [
      ...events.slice(0, firstWrite),
      {
        kind: "host",
        tokens: digest(
          RELEASE.updates[board]?.partitionTable?.offset ?? 0,
          partitionTable(board).length,
        ),
      },
      { kind: "device", bytes: answer },
      ...(refused
        ? []
        : [
            { kind: "host" as const, tokens: erase },
            { kind: "device" as const, bytes: ERASED },
            // The start of the write, its data, and the answer to each one.
            ...events.slice(write, write + 4),
            ...events.slice(check, check + 2),
          ]),
      ...events.slice(check + 2),
    ],
  };
}

/** The answer of the ROM loader with the MD5 digest of a part of the flash memory. */
export function digestAnswer(content: Buffer): number[] {
  const digest = createHash("md5").update(content).digest("hex");
  const head = [0xc0, 0x01, 0x13, 0x24, 0x00, 0, 0, 0, 0];
  return [...head, ...Buffer.from(digest), 0, 0, 0, 0, 0xc0];
}

/** The height below the buttons in which the hidden text of a window shows. */
export const spaceBelowButtons = (dialog: Locator): Promise<number> =>
  dialog.evaluate(async (dialog) => {
    // The window opens with a movement.
    await Promise.all(dialog.getAnimations().map(({ finished }) => finished));
    const { scrollTop, scrollHeight, clientHeight, clientTop } = dialog;
    if (scrollTop + clientHeight >= scrollHeight - 1) return 0;
    const buttons = dialog
      .querySelector("[data-slot=dialog-footer]")
      ?.getBoundingClientRect();
    const end = dialog.getBoundingClientRect().top + clientTop + clientHeight;
    return Math.round(end - (buttons?.bottom ?? 0));
  });
