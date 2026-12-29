import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import test from "node:test";

const DIRECTORY = new URL(
  "../../src/serial/xila_tools_browser/",
  import.meta.url,
);

test("the files of the browser module are the ones of its README", () => {
  const read = (name: string) => fs.readFileSync(new URL(name, DIRECTORY));
  const digests = [
    ...read("README.md")
      .toString()
      .matchAll(/^([0-9a-f]{64}) {2}(\S+)$/gm),
  ];
  assert.deepEqual(
    digests.map(([, , name = ""]) => name),
    fs
      .readdirSync(DIRECTORY)
      .filter((name) => name.startsWith("xila_tools_browser"))
      .sort(),
  );
  for (const [, digest, name = ""] of digests)
    assert.equal(
      createHash("sha256").update(read(name)).digest("hex"),
      digest,
      name,
    );
});
