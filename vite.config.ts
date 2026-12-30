import { execFileSync } from "node:child_process";

import { defineConfig } from "vite";

import { consoleModule } from "./configuration/console_module.ts";
import { contentSecurityPolicy } from "./configuration/content_security_policy.ts";
import { frameIsolation } from "./configuration/frame_isolation.ts";
import { nanoflashModules } from "./configuration/nanoflash_modules.ts";

/** The page shows the commit that it was built from. */
function commit(): string {
  return (
    process.env["GITHUB_SHA"] ??
    execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim()
  );
}

export default defineConfig({
  // Relative addresses work at a domain and in a directory of a domain.
  base: "./",
  define: { __COMMIT__: JSON.stringify(commit()) },
  build: {
    target: "es2023",
    // The policy permits no `data:` address, so each file stays a file.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    rolldownOptions: {
      // Base UI marks its files for a server that draws React. This page has none.
      onLog(level, log, write) {
        if (log.code !== "MODULE_LEVEL_DIRECTIVE") write(level, log);
      },
    },
  },
  // GitHub Pages sends the same header. A frame with a sandbox needs it.
  preview: { headers: { "Access-Control-Allow-Origin": "*" } },
  plugins: [
    contentSecurityPolicy(),
    frameIsolation(),
    nanoflashModules(),
    consoleModule(),
  ],
});
