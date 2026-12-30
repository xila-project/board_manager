import { expect, test, type Locator, type Page } from "@playwright/test";

import { portRequests, readSessions, useSessions } from "./false_serial.ts";
import { checkView, collectErrors } from "./helpers.ts";
import {
  install,
  spaceBelowButtons,
  stoppedSession,
  useRelease,
} from "./installation.ts";

/** The tests answer in the place of the website: no request leaves the computer. */
const WEBSITE = "https://www.xila.dev";
const HOST = `${WEBSITE}/board-flasher/`;

const HEIGHT = "xila-board-manager-height";
const RESULT = "xila-board-manager-result";
const THEME = "xila-board-manager-theme";

type Host = Window & { messages: { data: unknown; origin: string }[] };

/** The frame, below a sticky header and between two long parts of the page. */
const hostPage = (source: string, sandbox?: string) => `<!doctype html>
  <html lang="en"><title>Host</title>
  <style>
    html { color-scheme: light dark; scroll-padding-top: 80px }
    body { margin: 0; background: light-dark(#ffffff, #101112) }
    header { position: sticky; top: 0; height: 64px; background: light-dark(#ffffff, #101112) }
    div { height: 1500px }
    iframe { display: block; width: 100%; height: 640px; border: 0 }
  </style>
  <header></header><main><h1>Website</h1><div></div>
  <iframe title="Board manager" allow="serial *" src="${source}"
    ${sandbox === undefined ? "" : `sandbox="${sandbox}"`}></iframe>
  <div id="after"></div></main>
  <script>
    const frame = document.querySelector("iframe");
    window.messages = [];
    addEventListener("message", ({ data, origin, source }) => {
      if (source !== frame.contentWindow) return;
      window.messages.push({ data, origin });
      if (data.height) frame.style.height = data.height + "px";
    });
  </script></html>`;

/** Opens a page of the website, or of another site, with the page in a frame. */
async function openIn(
  page: Page,
  source: string,
  { host = HOST, sandbox }: { host?: string; sandbox?: string } = {},
) {
  await page.route(host, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: hostPage(source, sandbox),
    }),
  );
  await page.goto(host);
  await page.locator("iframe").scrollIntoViewIfNeeded();
  return page.frameLocator("iframe[allow]");
}

/**
 * Clicks when the page stands still. A new view changes the height of the
 * frame and the position of the page, and a click in this moment is lost.
 */
async function click(page: Page, target: Locator) {
  await still(page, target);
  await target.click();
}

async function still(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let before = "";
        let equal = 0;
        const compare = () => {
          const now = `${scrollY} ${document.body.offsetHeight}`;
          equal = now === before ? equal + 1 : 0;
          before = now;
          if (equal === 10) resolve();
          else requestAnimationFrame(compare);
        };
        compare();
      }),
  );
}

const messages = (page: Page) =>
  page.evaluate(() => (window as unknown as Host).messages);

/** The frame of the page in the test server. */
function frameOf(page: Page, baseURL: string | undefined) {
  const frame = page
    .frames()
    .find((entry) => entry.url().startsWith(`${baseURL}`));
  if (frame === undefined) throw new Error("the page has no frame");
  return frame;
}

/** The hidden width and height of the page in the frame. */
const overflowOf = (page: Page, baseURL: string | undefined) =>
  frameOf(page, baseURL).evaluate(() => {
    const { scrollWidth, clientWidth, scrollHeight, clientHeight } =
      document.documentElement;
    return [scrollWidth - clientWidth, scrollHeight - clientHeight];
  });

test("the website shows the complete page without a second header", async ({
  page,
  baseURL,
}) => {
  const errors = collectErrors(page);
  await useSessions(page, []);
  const frame = await openIn(page, `${baseURL}`);
  await expect(
    frame.getByRole("heading", { level: 2, name: "Manage your Xila board" }),
  ).toBeVisible();
  for (const role of ["banner", "contentinfo"] as const)
    await expect(frame.getByRole(role)).toHaveCount(0);
  await expect(frame.locator("h1")).toHaveCount(0);
  await expect(frame.getByRole("link", { name: "Overview" })).toHaveCount(0);
  await click(
    page,
    frame.getByRole("link", { name: "Install or update Xila" }),
  );
  await frame.getByRole("radio", { name: "Arduino Nano 33 BLE" }).check();
  // The complete page opens with the same view and the same board.
  const full = page.waitForEvent("popup");
  await click(page, frame.getByRole("link", { name: "Open in a full page" }));
  const complete = await full;
  await expect(complete).toHaveURL(`${baseURL}#firmware/nano-33-ble`);
  await expect(complete.getByRole("banner")).toBeVisible();
  await complete.close();
  await click(page, frame.getByRole("link", { name: "Overview" }));
  await click(
    page,
    frame.getByRole("link", { name: "Explore the demonstration" }),
  );
  await expect(frame.getByText("No board is connected.")).toBeInViewport();
  await click(page, frame.getByRole("link", { name: "Settings", exact: true }));
  await expect(
    frame.getByRole("heading", { level: 2, name: "Settings" }),
  ).toBeFocused();
  expect(errors).toEqual([]);
});

for (const fragment of [
  "",
  "#firmware/wt32-sc01-plus",
  "#connection",
  "#demonstration/applications",
])
  test(`the view ${fragment || "of the start"} is accessible in the website`, async ({
    page,
    baseURL,
  }) => {
    await useSessions(page, []);
    const frame = await openIn(page, `${baseURL}${fragment}`);
    await expect(frame.locator(".title")).toBeVisible();
    await checkView(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => overflowOf(page, baseURL)).toEqual([0, 0]);
  });

test("the frame sends its height, and does not scroll itself", async ({
  page,
  baseURL,
}) => {
  await useSessions(page, []);
  const frame = await openIn(page, `${baseURL}#firmware`);
  await expect(
    frame.getByRole("heading", { name: "Install or update Xila" }),
  ).toBeVisible();
  await expect.poll(() => overflowOf(page, baseURL)).toEqual([0, 0]);
  await frame.getByRole("radio", { name: "WT32-SC01 Plus" }).check();
  const last = async () => (await messages(page)).at(-1)?.data;
  await expect
    .poll(async () => ((await last()) as { height: number }).height)
    .toBeGreaterThan(900);
  await expect.poll(() => overflowOf(page, baseURL)).toEqual([0, 0]);
  const heights = (await messages(page)).map(({ data, origin }) => {
    expect(origin).toBe(new URL(`${baseURL}`).origin);
    const { height, ...rest } = data as { height: number };
    expect(rest).toEqual({ type: HEIGHT });
    return height;
  });
  expect(heights.every((height) => Number.isInteger(height))).toBe(true);
  // A short view gives the smallest height, not the height of the frame.
  await click(page, frame.getByRole("link", { name: "Overview" }));
  await expect.poll(last).toEqual({ type: HEIGHT, height: 640 });
});

test("only the website around the frame changes the theme", async ({
  page,
  baseURL,
}) => {
  await useSessions(page, []);
  await page.emulateMedia({ colorScheme: "light" });
  const frame = await openIn(page, `${baseURL}`);
  await expect(frame.locator(".title")).toBeVisible();
  const root = frame.locator("html");
  const send = (message: unknown) =>
    page.evaluate(
      (message) => window.frames[0]?.postMessage(message, "*"),
      message,
    );
  await send({ type: THEME, theme: "dark" });
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(root).toHaveCSS("color-scheme", "dark");
  // The user did not select it here, so the page does not keep it.
  expect(
    await frameOf(page, baseURL).evaluate(() => localStorage.getItem("theme")),
  ).toBeNull();

  const address = page.url();
  for (const message of [
    null,
    "light",
    { type: THEME },
    { type: THEME, theme: "blue" },
    { type: THEME, theme: ["light"] },
    { type: "theme", theme: "light" },
    { type: "connect" },
    { type: "xila-board-manager-install", board: "nano-33-ble" },
  ])
    await send(message);
  // Another window of the website, then a window of another site.
  for (const other of [`${WEBSITE}/other/`, "https://other.example/"]) {
    await page.route(other, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><title>Other</title><script>
          parent.frames[0].postMessage({ type: "${THEME}", theme: "light" }, "*");
          parent.postMessage("sent", "*");
        </script>`,
      }),
    );
    await page.evaluate(
      (source) =>
        new Promise<void>((resolve) => {
          addEventListener("message", ({ data }) => {
            if (data === "sent") resolve();
          });
          const frame = document.createElement("iframe");
          frame.src = source;
          document.body.append(frame);
        }),
      other,
    );
  }
  // The frame reads its messages in their order.
  await frameOf(page, baseURL).evaluate(
    () =>
      new Promise((resolve) => {
        addEventListener("message", resolve, { once: true });
        postMessage("last", "*");
      }),
  );
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(frame.locator(".title")).toHaveText("Manage your Xila board");
  await expect(frame.getByRole("dialog")).toHaveCount(0);
  expect(page.url()).toBe(address);
  expect(await frameOf(page, baseURL).evaluate(() => location.hash)).toBe("");
});

test("an installation in the frame shows its window in the visible part", async ({
  page,
  baseURL,
}) => {
  await useRelease(page, readSessions("esp32-s3"));
  await page.setViewportSize({ width: 1024, height: 700 });
  const frame = await openIn(page, `${baseURL}#firmware/wt32-sc01-plus`);
  const dialog = frame.getByRole("dialog");
  const erase = frame.getByRole("button", { name: "Erase and install" });
  // The first click is a click of the user in the frame.
  await click(page, erase);
  await expect(dialog).toBeInViewport({ ratio: 1 });
  const place = await dialog.boundingBox();
  expect(place?.y).toBeGreaterThanOrEqual(64);
  await install(dialog, "WT32-SC01 Plus");
  const result = frame.getByRole("heading", {
    name: "Xila is installed on the WT32-SC01 Plus.",
  });
  await expect(result).toBeFocused();
  await expect(result).toBeInViewport({ ratio: 1 });
  // A page of the website replaces the page, and does not open in the frame.
  await page.evaluate(() => (document.title = "The same page"));
  await click(page, frame.getByRole("link", { name: "Start Xila" }));
  await expect(page).toHaveURL(`${HOST}#start-xila`);
  await expect(page).toHaveTitle("The same page");
  await expect(result).toBeVisible();
});

/** The messages that are not a height. */
const results = async (page: Page) =>
  (await messages(page))
    .map(({ data }) => data as { type: string })
    .filter(({ type }) => type !== HEIGHT);

test("the frame sends the result of each try, and nothing else about it", async ({
  page,
  baseURL,
}) => {
  await useRelease(page, [
    null,
    stoppedSession(20),
    ...readSessions("esp32-s3"),
  ]);
  const frame = await openIn(page, `${baseURL}#firmware/wt32-sc01-plus`);
  const dialog = frame.getByRole("dialog");
  const erase = frame.getByRole("button", { name: "Erase and install" });
  const message = {
    type: RESULT,
    action: "install",
    board: "wt32-sc01-plus",
  };
  // A question that the user closes is not a try.
  await click(page, erase.first());
  await click(page, dialog.getByRole("button", { name: "Cancel" }));
  await expect(dialog).toHaveCount(0);
  expect(await results(page)).toEqual([]);
  await click(page, erase);
  await install(dialog, "WT32-SC01 Plus");
  const expected: unknown[] = [];
  for (const [text, result] of [
    ["No port is selected.", "cancelled"],
    ["The connection to the board stopped.", "failure"],
  ] as const) {
    await expect(dialog.getByRole("alert")).toContainText(text);
    expected.push({ ...message, result });
    await expect.poll(() => results(page)).toEqual(expected);
    await dialog.getByRole("button", { name: "Try again" }).click();
  }
  await expect(frame.locator("#result")).toBeFocused();
  expected.push({ ...message, result: "success" });
  await expect.poll(() => results(page)).toEqual(expected);
});

test("a window that the user closes at a second step is a cancelled try", async ({
  page,
  baseURL,
}) => {
  await page.clock.install();
  await useRelease(page, readSessions("nano-33-ble"));
  const frame = await openIn(page, `${baseURL}#firmware/nano-33-ble`);
  const dialog = frame.getByRole("dialog");
  await frame.getByRole("button", { name: "Update the firmware" }).click();
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Update the firmware" }).click();
  await expect(
    dialog.getByRole("listitem").filter({ hasText: /^Connect to the board$/ }),
  ).toHaveAttribute("aria-current", "step");
  await page.clock.runFor(16_000);
  await page.clock.resume();
  await expect(dialog).toContainText("now in its boot loader");
  expect(await results(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect
    .poll(() => results(page))
    .toEqual([
      {
        type: RESULT,
        action: "update",
        board: "nano-33-ble",
        result: "cancelled",
      },
    ]);
});

test("the page outside a frame sends no result", async ({ page }) => {
  await useRelease(page, readSessions("esp32-s3"));
  await page.addInitScript(() => {
    const host = window as unknown as Host;
    host.messages = [];
    addEventListener("message", ({ data, origin }) =>
      host.messages.push({ data, origin }),
    );
  });
  await page.goto("/#firmware/wt32-sc01-plus");
  await page.getByRole("button", { name: "Erase and install" }).click();
  await install(page.getByRole("dialog"), "WT32-SC01 Plus");
  await expect(page.locator("#result")).toBeFocused();
  expect(await messages(page)).toEqual([]);
});

for (const [width, height, positions] of [
  [1440, 900, [270, 450, 630, 855]],
  [390, 844, [253, 422, 591, 802]],
  [720, 450, [135, 225, 315, 425]],
] as const)
  for (const position of positions)
    test(`a window shows its title and its action with the button at ${position} of ${height} pixels`, async ({
      page,
      baseURL,
    }) => {
      await useRelease(page, []);
      await page.setViewportSize({ width, height });
      const frame = await openIn(page, `${baseURL}#firmware/wt32-sc01-plus`);
      const name = "Erase and install";
      const erase = frame.getByRole("button", { name });
      await still(page, erase);
      const box = await erase.boundingBox();
      await page.evaluate((way) => scrollBy(0, way), (box?.y ?? 0) - position);
      await click(page, erase);
      const dialog = frame.getByRole("dialog");
      const title = dialog.getByRole("heading", { level: 2 });
      await expect(title).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByRole("button", { name })).toBeInViewport({
        ratio: 1,
      });
      expect(await spaceBelowButtons(dialog)).toBeLessThanOrEqual(0);
      // The header of the website does not cover the title.
      expect((await title.boundingBox())?.y).toBeGreaterThanOrEqual(64);
      await expect(dialog.getByRole("textbox")).not.toBeFocused();
      await dialog.getByRole("textbox").focus();
      await expect(dialog.getByRole("textbox")).toBeInViewport({ ratio: 1 });
    });

test("the notice after an operation shows in the visible part", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  const frame = await openIn(page, `${baseURL}#demonstration/applications`);
  await click(page, frame.getByRole("button", { name: /^Remove/ }).first());
  await click(
    page,
    frame.getByRole("dialog").getByRole("button", { name: "Remove" }),
  );
  const notice = frame.getByRole("status").getByText("removed");
  await expect(notice).toBeInViewport({ ratio: 1 });
  // The demonstration has no result for the website.
  expect(await results(page)).toEqual([]);
});

/** The page asks for no serial code, and shows the demonstration. */
async function expectDemonstration(
  page: Page,
  open: () => Promise<ReturnType<Page["frameLocator"]>>,
) {
  const files: string[] = [];
  page.on("request", (request) => files.push(request.url()));
  const frame = await open();
  await expect(
    frame.getByText("Demonstration. No board is connected."),
  ).toBeVisible();
  await expect(
    frame.getByRole("link", { name: "Open the complete page" }),
  ).toBeVisible();
  expect(files.filter((file) => /complete|nanoflash/.test(file))).toEqual([]);
  // The frame of another site sends no message at all.
  expect((await messages(page)) ?? []).toEqual([]);
}

for (const host of [
  "https://other.example/",
  "https://xila.dev/",
  "http://www.xila.dev/",
  "https://www.xila.dev:8443/",
  "https://www.xila.dev.example/",
])
  test(`a frame in ${host} shows the demonstration`, ({ page, baseURL }) =>
    expectDemonstration(page, () =>
      openIn(page, `${baseURL}#firmware`, { host }),
    ));

test("a sandbox that removes the origin shows the demonstration", ({
  page,
  baseURL,
}) =>
  expectDemonstration(page, () =>
    openIn(page, `${baseURL}`, { sandbox: "allow-scripts allow-popups" }),
  ));

for (const outer of [`${WEBSITE}/other/`, "https://other.example/"])
  test(`the website in a frame of ${outer} shows the demonstration`, ({
    page,
    baseURL,
  }) =>
    expectDemonstration(page, async () => {
      await page.route(outer, (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<!doctype html><title>Outer</title>
            <iframe title="Website" src="${HOST}" allow="serial *"></iframe>`,
        }),
      );
      await page.route(HOST, (route) =>
        route.fulfill({
          contentType: "text/html",
          body: hostPage(`${baseURL}`),
        }),
      );
      await page.goto(outer);
      return page.frameLocator("iframe[allow]").frameLocator("iframe[allow]");
    }));

test("a browser without the list of ancestors shows the demonstration", ({
  page,
  baseURL,
}) =>
  expectDemonstration(page, async () => {
    // A page cannot change this property, so the test changes its name in the file.
    await page.route("**/assets/index-*.js", async (route) => {
      const response = await route.fetch();
      const code = await response.text();
      expect(code).toContain(".ancestorOrigins");
      await route.fulfill({
        response,
        body: code.replaceAll(".ancestorOrigins", ".missing"),
      });
    });
    return openIn(page, `${baseURL}`);
  }));

test("the address of the frame starts nothing", async ({ page, baseURL }) => {
  await useSessions(page, []);
  for (const fragment of ["#firmware/nano-33-ble", "#connection"]) {
    await openIn(page, `${baseURL}${fragment}`);
    const frame = page.frameLocator("iframe[allow]");
    await expect(frame.locator(".title")).toBeVisible();
    await expect(frame.getByRole("dialog")).toHaveCount(0);
    expect(
      await frameOf(page, baseURL).evaluate(
        () => navigator.serial !== undefined,
      ),
    ).toBe(true);
  }
  expect(await portRequests(page)).toEqual([]);
});
