import path from "node:path";
import { fileURLToPath } from "node:url";

import type { Plugin } from "vite";

/** The mode of the build for the browser tests. */
const TEST_DOUBLE = "test-double";
const TEST_DOUBLE_FILE = "tests/console/console_session.ts";

const fileOf = (name: string) =>
  fileURLToPath(new URL(`../${name}`, import.meta.url));

/** The pinned release does not name its storage format yet. */
const TEST_STORAGE_FORMAT = 2;

/**
 * Selects the browser module of `tools`. The browser tests build the page a
 * second time with its test double, in another directory. A build that would
 * put the double in the published directory `dist` stops. This second page also
 * has a storage format in its release.
 */
export function consoleModule(): Plugin {
  let directory = "";
  let isTest = false;
  return {
    name: "xila-console-module",
    enforce: "pre",
    config: (_configuration, { mode }) => ({
      resolve: {
        alias: {
          "#console_module": fileOf(
            mode === TEST_DOUBLE
              ? TEST_DOUBLE_FILE
              : "src/serial/console_module.ts",
          ),
        },
      },
    }),
    configResolved({ build, mode }) {
      directory = path.basename(build.outDir);
      isTest = mode === TEST_DOUBLE;
    },
    transform(code, id) {
      if (!isTest || id !== fileOf("src/firmware/release.json")) return null;
      const release = JSON.parse(code) as object;
      return JSON.stringify({ ...release, storageFormat: TEST_STORAGE_FORMAT });
    },
    generateBundle(_options, bundle) {
      const double = fileOf(TEST_DOUBLE_FILE);
      const hasDouble = Object.values(bundle).some(
        (output) =>
          output.type === "chunk" && output.moduleIds.includes(double),
      );
      if (hasDouble && directory !== "dist-test-double")
        this.error(`The test double must not be in ${directory}`);
    },
  };
}
