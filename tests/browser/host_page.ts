import { expect, type Locator, type Page } from "@playwright/test";

/** The tests answer in the place of the website: no request leaves the computer. */
export const WEBSITE = "https://www.xila.dev";
export const HOST = `${WEBSITE}/board-flasher/`;

/** The frame, below a sticky header and between two long parts of the page. */
export const hostPage = (source: string, sandbox?: string) => `<!doctype html>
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
export async function openIn(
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
export async function click(page: Page, target: Locator) {
  await still(page, target);
  await target.click();
}

export async function still(page: Page, target: Locator) {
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
