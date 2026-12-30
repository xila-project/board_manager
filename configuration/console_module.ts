import path from "node:path";
import { fileURLToPath } from "node:url";

import type { Plugin } from "vite";

/** The mode of the build for the browser tests. */
const TEST_DOUBLE = "test-double";
const TEST_DOUBLE_FILE = "tests/console/console_session.ts";

const fileOf = (name: string) =>
  fileURLToPath(new URL(`../${name}`, import.meta.url));

/**
 * Selects the browser module of `tools`. The browser tests build the page a
 * second time with its test double, in another directory. A build that would
 * put the double in the published directory `dist` stops.
 */
export function consoleModule(): Plugin {
  let directory = "";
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
    configResolved({ build }) {
      directory = path.basename(build.outDir);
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
