import { expect, test, type Page } from "@playwright/test";

const SANDBOX =
  "allow-scripts allow-popups allow-popups-to-escape-sandbox" as const;

/** Opens the page in a frame of another site. Counts each read and each `in` check of Web Serial. */
async function openInFrame(page: Page, address: string, sandbox?: string) {
  await page.addInitScript(() => {
    const uses = { count: 0 };
    Object.assign(globalThis, { serialUses: uses });
    const parent = Object.getPrototypeOf(Navigator.prototype) as object;
    delete (Navigator.prototype as { serial?: unknown }).serial;
    Object.setPrototypeOf(
      Navigator.prototype,
      new Proxy(parent, {
        has(target, name) {
          if (name === "serial") uses.count += 1;
          return Reflect.has(target, name);
        },
        get(target, name, receiver) {
          if (name === "serial") uses.count += 1;
          return Reflect.get(target, name, receiver) as unknown;
        },
      }),
    );
  });
  // The same server under another name is another site for the browser.
  const host = `${address.replace("127.0.0.1", "localhost")}host/`;
  await page.route(host, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><title>Host</title><iframe title="Manager"
        style="width: 100%; height: 800px" allow="serial" src="${address}"
        ${sandbox === undefined ? "" : `sandbox="${sandbox}"`}></iframe>`,
    }),
  );
  await page.goto(host);
  return page.frameLocator("iframe");
}

for (const sandbox of [SANDBOX, undefined])
  test(`a frame ${sandbox === undefined ? "without" : "with"} a sandbox loads the demonstration without serial code`, async ({
    page,
    baseURL,
  }) => {
    const files: string[] = [];
    page.on("request", (request) => files.push(request.url()));
    const frame = await openInFrame(page, baseURL ?? "", sandbox);
    await expect(frame.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      frame.getByText("Demonstration. No board is connected."),
    ).toBeVisible();
    await expect(
      frame.getByRole("link", { name: "Open the complete page" }),
    ).toHaveAttribute("href", `${baseURL ?? ""}#demonstration/board`);
    await frame
      .getByRole("link", { name: "Applications", exact: true })
      .click();
    await expect(
      frame.getByRole("heading", { level: 1, name: "Applications" }),
    ).toBeFocused();
    expect(files.filter((file) => /complete|nanoflash/.test(file))).toEqual([]);
    const inner = page.frames().find((entry) => entry !== page.mainFrame());
    expect(
      await inner?.evaluate(
        () =>
          (globalThis as unknown as { serialUses: { count: number } })
            .serialUses.count,
      ),
    ).toBe(0);
  });

test("the complete page has no banner", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("No board is connected.")).toHaveCount(0);
});
