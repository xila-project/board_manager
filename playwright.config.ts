import net from "node:net";

import { defineConfig, devices } from "@playwright/test";

/** A port that no program uses, so that a test never meets another server. */
async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  const address = server.address();
  await new Promise((resolve) => server.close(resolve));
  if (address === null || typeof address === "string")
    throw new Error("the system gave no port");
  return address.port;
}

// The worker processes read this file again. They inherit the first port.
const port = (process.env["XILA_TEST_PORT"] ??= String(await freePort()));
const chromium = process.env["XILA_CHROMIUM_PATH"];

export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: true,
  forbidOnly: process.env["CI"] !== undefined,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${port}/`,
    ...devices["Desktop Chrome"],
    launchOptions: {
      // The false host page of the frame test has no address, so Chromium
      // treats it as a public page that opens a local one.
      args: ["--disable-features=LocalNetworkAccessChecks"],
      ...(chromium === undefined ? {} : { executablePath: chromium }),
    },
  },
  webServer: {
    command: `npx vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    port: Number(port),
    reuseExistingServer: false,
  },
});
