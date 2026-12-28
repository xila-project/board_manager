import { execFileSync } from "node:child_process";

import { defineConfig } from "vite";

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
    modulePreload: { polyfill: false },
  },
});
