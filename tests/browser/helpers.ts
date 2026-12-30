import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const WIDTHS = [320, 390, 768, 1024, 1440] as const;
export const THEMES = ["light", "dark"] as const;

/**
 * Checks a view at each width in both themes: no horizontal scroll, and no
 * accessibility fault that axe finds.
 */
export async function checkView(page: Page): Promise<void> {
  for (const theme of THEMES) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow, `horizontal scroll at ${width} pixels`).toBe(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations.flatMap(({ nodes }) => nodes.map((n) => n.failureSummary)),
        `${theme} theme at ${width} pixels`,
      ).toEqual([]);
    }
  }
}

/** Collects each error of the page, with the violations of its policy. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

/** Answers the requests for the registry and its archives with false files. */
export async function useRegistry(
  page: Page,
  files: ReadonlyMap<string, Uint8Array>,
): Promise<void> {
  await page.route(
    ({ origin }) =>
      ["https://registry.xila.dev", "https://xila-project.github.io"].includes(
        origin,
      ),
    (route) => {
      const content = files.get(route.request().url());
      return route.fulfill({
        status: content ? 200 : 404,
        headers: { "Access-Control-Allow-Origin": "*" },
        ...(content && { body: Buffer.from(content) }),
      });
    },
  );
}
