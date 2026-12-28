import assert from "node:assert/strict";
import test from "node:test";

import { build } from "vite";

const buildInto = (outDir: string) =>
  build({
    mode: "test-double",
    logLevel: "silent",
    build: { outDir, write: false },
  });

test("the published directory never gets the test double", async () => {
  await assert.rejects(buildInto("dist"), /test double must not be in dist/);
  await buildInto("dist-test-double");
});
