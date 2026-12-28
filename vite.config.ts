import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vite";

import { contentSecurityPolicy } from "./configuration/content_security_policy.ts";
import { frameIsolation } from "./configuration/frame_isolation.ts";
import { nanoflashModules } from "./configuration/nanoflash_modules.ts";

const TEST_DOUBLE = "test-double";

/** The page shows the commit that it was built from. */
function commit(): string {
  return (
    process.env["GITHUB_SHA"] ??
    execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim()
  );
}

/**
 * The browser module of `tools`. The browser tests build the page a second time
 * with its test double. No other build can have the double.
 */
const consoleModule = (mode: string) =>
  fileURLToPath(
    new URL(
      mode === TEST_DOUBLE
        ? "tests/console/console_session.ts"
        : "src/serial/console_module.ts",
      import.meta.url,
    ),
  );

export default defineConfig(({ mode }) => ({
  // Relative addresses work at a domain and in a directory of a domain.
  base: "./",
  define: { __COMMIT__: JSON.stringify(commit()) },
  resolve: { alias: { "#console_module": consoleModule(mode) } },
  build: {
    target: "es2023",
    // The policy permits no `data:` address, so each file stays a file.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
  // GitHub Pages sends the same header. A frame with a sandbox needs it.
  preview: { headers: { "Access-Control-Allow-Origin": "*" } },
  plugins: [contentSecurityPolicy(), frameIsolation(), nanoflashModules()],
}));
