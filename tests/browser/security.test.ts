import { expect, test } from "@playwright/test";

import { collectErrors } from "./helpers.ts";

test("the page starts without an error and loads its own files only", async ({
  page,
  baseURL,
}) => {
  const errors = collectErrors(page);
  const addresses: string[] = [];
  page.on("request", (request) => addresses.push(request.url()));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(errors).toEqual([]);
  expect(addresses.filter((url) => !url.startsWith(baseURL ?? ""))).toEqual([]);
});

test("the policy refuses foreign code, foreign data and text as markup", async ({
  page,
}) => {
  await page.goto("/");
  const refusals = await page.evaluate(async () => {
    const nameOfError = (action: () => void) => {
      try {
        action();
        return "accepted";
      } catch (error) {
        return (error as Error).name;
      }
    };
    const violation = new Promise((resolve) =>
      document.addEventListener("securitypolicyviolation", (event) => {
        if (event.effectiveDirective === "connect-src") resolve("refused");
      }),
    );
    const script = document.createElement("script");
    void fetch("https://foreign.example/data").catch(() => undefined);
    return {
      code: nameOfError(() => {
        script.src = "https://foreign.example/script.js";
      }),
      markup: nameOfError(() => {
        document.body.insertAdjacentHTML("beforeend", "<b>text</b>");
      }),
      data: await violation,
    };
  });
  expect(refusals).toEqual({
    code: "TypeError",
    markup: "TypeError",
    data: "refused",
  });
});
