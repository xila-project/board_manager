import fs from "node:fs";

import { expect, test } from "@playwright/test";

import {
  asked,
  portRequests,
  readSessions,
  remainingEvents,
  useSessions,
  type Session,
} from "./false_serial.ts";
import { BOARDS } from "../../src/firmware/boards.ts";
import { manifestAddress, RELEASE } from "../../src/firmware/release.ts";
import { checkView, collectErrors } from "./helpers.ts";
import {
  FILES,
  install,
  MISSING,
  openQuestion,
  recordedSession,
  stoppedSession,
  spaceBelowButtons,
} from "./installation.ts";

/** The boards on which nanoflash does not see an older storage. */
const ASKED = ["wt32-sc01", "esp32-generic"];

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
  await expect(page.getByRole("link", { name: "Start Xila" })).toHaveAttribute(
    "href",
    "https://www.xila.dev/board-flasher/#start-xila",
  );
  await expect(
    page.getByRole("link", { name: "Connect a board" }),
  ).toHaveAttribute("href", "#connection");
  await expect(page.locator("details.log")).not.toHaveAttribute("open");
  await page.getByText("Log", { exact: true }).click();
  const log = await page.getByRole("group", { name: "Log" }).innerText();
  expect(log.replace(/^[\d.]+ s: /gm, "").split("\n")).toEqual([
    `Install, WT32-SC01 Plus, ${RELEASE.tag}`,
    "Read the files",
    "Connect to the board",
    "Erase the board and write the files",
    "Compare the content of the board",
    "Restart the board",
    expect.stringMatching(/^esp32-s3, \d+ bytes of flash memory$/),
  ]);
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
  await checkView(page);
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(alert).toContainText("The connection to the board stopped.");
  await expect(alert).toContainText("possibly does not start");
  // The log has both attempts, and the text of the library for each failure.
  const log = dialog.getByRole("group", { name: "Log" });
  await expect(log).toBeHidden();
  await dialog.getByText("Log", { exact: true }).click();
  expect((await log.innerText()).match(/s: Install, /g)).toHaveLength(2);
  await expect(log).toContainText(/s: no port was chosen/);
  await expect(log).toContainText("the device disconnected while writing");
  await expect(
    dialog.getByRole("button", { name: "Show all ports" }),
  ).toHaveCount(0);
  await checkView(page);
});

const bridgeManifest = JSON.stringify({
  board: [
    {
      identifier: "board",
      protocol: "espressif",
      chip: "esp32",
      layout: "espressif.toml",
      reset: "espressif-classic",
      image: [{ partition: "application", path: "application.bin" }],
    },
  ],
});

for (const [board, file, vendors] of [
  ["WT32-SC01", "wt32-sc01", [0x10c4]],
  ["ESP32 generic board", "esp32-generic", [0x10c4, 0x1a86, 0x0403, 0x067b]],
] as const)
  test(`an installation on the ${board} shows its usual ports, then all ports`, async ({
    page,
  }) => {
    const dialog = await openQuestion(page, board, [], {
      [`${file}-install.json`]: bridgeManifest,
    });
    const all = dialog.getByRole("button", { name: "Show all ports" });
    await expect(all).toHaveCount(0);
    await install(dialog, board);
    const alert = dialog.getByRole("alert");
    await expect(alert).toContainText("The list had only the usual ports");
    await all.click();
    await expect.poll(async () => (await portRequests(page)).length).toBe(2);
    expect(await portRequests(page)).toEqual([
      vendors.map((usbVendorId) => ({ usbVendorId })),
      [],
    ]);
    await expect(alert.locator(".error")).toHaveText(
      "No port is selected. Nothing is changed on the board.",
    );
    // The choice stays until the window closes.
    await expect(all).toHaveCount(0);
    await dialog.getByRole("button", { name: "Try again" }).click();
    await expect.poll(async () => (await portRequests(page)).at(2)).toEqual([]);
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Erase and install" }).click();
    await install(dialog, board);
    await expect(all).toBeVisible();
  });

test("a port that another program uses has its own text", async ({ page }) => {
  const session = recordedSession();
  const dialog = await openQuestion(page, "WT32-SC01 Plus", [
    { ...session, busy: true },
  ]);
  await install(dialog, "WT32-SC01 Plus");
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("each other tab of this page");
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
  await expect(page).toHaveURL(/#firmware\/wt32-sc01-plus$/);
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
  await expect(page.getByRole("dialog")).toHaveCount(0);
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
  const card = page.getByText("the microSD card", { exact: true });
  await page.getByRole("radio", { name: "WT32-SC01 Plus" }).check();
  await expect(card).toBeVisible();
  // The notes about an older build do not stop the user of a new board.
  const older = page.getByText(
    "a card that a build from before 28 December 2026 wrote",
  );
  await expect(older).toBeHidden();
  await page.getByText("If the board already has Xila").click();
  await expect(older).toBeVisible();
  await expect(page.getByRole("link", { name: "Back up" })).toBeVisible();
  await checkView(page);
  const link = (name: string) => page.getByRole("link", { name, exact: true });
  await expect(link(RELEASE.tag)).toHaveAttribute(
    "href",
    `https://github.com/xila-project/platforms/releases/tag/${RELEASE.tag}`,
  );
  await expect(link("f8cd411f24")).toHaveAttribute(
    "href",
    "https://github.com/xila-project/platforms/commit/f8cd411f24",
  );
  await page.getByRole("radio", { name: "WT32-SC01 ESP32" }).check();
  await expect(card).toHaveCount(0);
  await expect(page.getByText("none of your data")).toBeVisible();
  await expect(page.getByText("If the board already has Xila")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 3 })).toHaveText([
    "Install",
    "Update",
  ]);
});

test("no text shows below the buttons of a long window", async ({ page }) => {
  for (const [width, height] of [
    [1280, 400],
    [390, 500],
  ] as const) {
    await page.setViewportSize({ width, height });
    const dialog = await openQuestion(page, "WT32-SC01 Plus", []);
    const hidden = await dialog.evaluate(
      ({ scrollHeight, clientHeight }) => scrollHeight - clientHeight,
    );
    expect(hidden).toBeGreaterThan(50);
    expect(await spaceBelowButtons(dialog)).toBeLessThanOrEqual(0);
    await checkView(page);
  }
});

test("an address selects a board, and starts nothing", async ({ page }) => {
  await useSessions(page, []);
  const radio = (name: string) => page.getByRole("radio", { name });
  const dialog = page.getByRole("dialog");
  await page.goto("/#firmware/nano-33-ble");
  await expect(radio("Arduino Nano 33 BLE")).toBeChecked();
  await expect(dialog).toHaveCount(0);
  expect(await portRequests(page)).toEqual([]);
  // A selection changes the address, without a new entry in the history.
  await radio("WT32-SC01 Plus").check();
  await expect(page).toHaveURL(/#firmware\/wt32-sc01-plus$/);
  await page.reload();
  await expect(radio("WT32-SC01 Plus")).toBeChecked();
  // The name of one board must not confirm the installation on another one.
  await page.getByRole("button", { name: "Erase and install" }).click();
  await dialog.getByRole("textbox").fill("WT32-SC01 Plus");
  await page.evaluate(() => (location.hash = "#firmware/nano-33-ble"));
  await expect(dialog).toHaveCount(0);
  await expect(radio("Arduino Nano 33 BLE")).toBeChecked();
  for (const fragment of ["#firmware/other", "#firmware"]) {
    await page.goto(`/${fragment}`);
    await expect(page.getByText("Select your board to see")).toBeVisible();
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  }
});

test("a selection keeps the question that opens directly after it", async ({
  page,
}) => {
  await useSessions(page, []);
  await page.goto("/#firmware/wt32-sc01-plus");
  const erase = page.getByRole("button", { name: "Erase and install" });
  await expect(erase).toBeVisible();
  // Both events come before the event for the new address.
  await page.evaluate(async () => {
    const changed = new Promise((resolve) =>
      addEventListener("hashchange", resolve),
    );
    document.querySelector<HTMLElement>("label:nth-of-type(3) input")?.click();
    [...document.querySelectorAll("button")]
      .find(({ textContent }) => textContent === "Erase and install")
      ?.click();
    await changed;
    // The view draws the new address.
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  await expect(page).toHaveURL(/#firmware\/nano-33-ble$/);
  await expect(page.getByRole("dialog")).toContainText(
    "Erase the Arduino Nano 33 BLE",
  );
});

for (const [device, options, text] of [
  [
    "a phone",
    { isMobile: true, hasTouch: true },
    "Open this page on a computer to do this.",
  ],
  [
    "a computer",
    {},
    "Open this page in Chrome, Edge, Opera, Zen or a current Firefox to do this.",
  ],
] as const)
  test(`${device} without Web Serial says where to install and update`, async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      ...options,
      baseURL: baseURL ?? "",
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      delete (Navigator.prototype as { serial?: unknown }).serial;
    });
    await page.goto("/#firmware/wt32-sc01-plus");
    await expect(page.getByText(text)).toHaveCount(2);
    await context.close();
  });

test("each board has only its own warnings", async ({ page }) => {
  await useSessions(page, []);
  await page.goto("/#firmware");
  await expect(page.getByText("not in products in the field")).toBeVisible();
  const warnings = {
    "Nobody has tested this build on this board": ["nano-33-ble"],
    "has only a shell": ["nano-33-ble", "esp32-c3-generic"],
    "includes no application": [
      "esp32-generic",
      "esp32-s3-generic",
      "esp32-c6-generic",
    ],
    "but not Home Assistant": ["wt32-sc01-plus"],
    "This firmware has no Wi-Fi": ["wt32-sc01"],
    "Find the driver": [
      "wt32-sc01",
      "esp32-generic",
      "esp32-s3-generic",
      "esp32-c3-generic",
      "esp32-c6-generic",
    ],
    "from the command line": [],
  };
  for (const { name, chipName, identifier } of BOARDS) {
    await page.getByRole("radio", { name: `${name} ${chipName}` }).check();
    for (const [text, boards] of Object.entries(warnings))
      await expect(page.getByText(text)).toHaveCount(
        (boards as string[]).includes(identifier) ? 1 : 0,
      );
  }
  await expect(
    page.getByRole("link", { name: "Find the driver" }),
  ).toHaveAttribute("href", /^https:\/\/docs\.espressif\.com\//);
});

for (const variant of ["install", "update"] as const)
  test(`nanoflash accepts the files of the release for each board, ${variant}`, async ({
    page,
  }) => {
    // The cable is removed at the first contact, after the checks of the files.
    const lost = BOARDS.map((board): Session => {
      const file = `../../public/${manifestAddress(board, variant)}`;
      const text = fs.readFileSync(new URL(file, import.meta.url), "utf8");
      const { board: entries } = JSON.parse(text) as {
        board: { "application-devices"?: Omit<Session, "events">[] }[];
      };
      // A generic board has a USB-to-UART bridge.
      const bridge = { vendor: 0x10c4, product: 0xea60 };
      const device = entries[0]?.["application-devices"]?.[0] ?? bridge;
      const session: Session = { ...device, events: [{ kind: "disconnect" }] };
      return variant === "update" && !board.withoutConsole
        ? asked(session)
        : session;
    });
    await page.clock.install();
    await useSessions(page, lost);
    await page.goto("/#firmware");
    const dialog = page.getByRole("dialog");
    for (const { name, chipName, identifier } of BOARDS) {
      await page.getByRole("radio", { name: `${name} ${chipName}` }).check();
      if (variant === "install") {
        await page.getByRole("button", { name: "Erase and install" }).click();
        await install(dialog, name);
      } else {
        const button = { name: "Update the firmware" };
        await page.getByRole("button", button).click();
        // The page cannot ask this board, so it asks the user first.
        if (identifier === "nano-33-ble")
          await dialog.getByRole("checkbox").check();
        await dialog.getByRole("button", button).click();
        // The table shows the build of the other boards.
        if (ASKED.includes(identifier)) {
          await dialog.getByRole("checkbox").check();
          await dialog.getByRole("button", button).click();
        }
      }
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
  const notice = page.getByText("cannot open a USB port");
  await page.goto("/");
  await expect(notice).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Explore the demonstration" }),
  ).toBeVisible();
  for (const name of ["Install or update Xila", "Connect a board"])
    await expect(page.getByRole("link", { name })).toHaveCount(0);
  await checkView(page);
  await page.goto("/#firmware");
  // The user sees it before the selection of a board.
  await expect(notice).toBeVisible();
  await page.getByRole("radio", { name: "WT32-SC01 Plus" }).check();
  await expect(notice).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: "Command line" }),
  ).toHaveAttribute(
    "href",
    "https://www.xila.dev/how-to/install-on-a-board/#before-you-build-the-firmware",
  );
  await checkView(page);
  await expect(
    page.getByRole("button", { name: "Erase and install" }),
  ).toHaveCount(0);
});
