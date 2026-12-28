import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  isUnusedModule,
  USED_MODULES,
} from "../../configuration/nanoflash_modules.ts";

const DIRECTORY = path.join(
  import.meta.dirname,
  "../../node_modules/nanoflash/dist/wasm",
);

test("only the modules for the supported boards are used", () => {
  const files = fs
    .readdirSync(DIRECTORY)
    .filter((name) => name.endsWith(".js"))
    .map((name) => path.join(DIRECTORY, name));
  const used = files.filter((file) => !isUnusedModule(file));
  assert.deepEqual(
    used.map((file) => path.basename(file)).sort(),
    USED_MODULES.map((name) => `nanoflash_${name}.js`),
  );
  assert.equal(isUnusedModule("/nanoflash/dist/flash.js"), false);
});
