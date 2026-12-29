import assert from "node:assert/strict";
import test from "node:test";

import { CONTENT_SECURITY_POLICY } from "../../configuration/content_security_policy.ts";
import { ARCHIVES, REGISTRY } from "../../src/registry/addresses.ts";

const directives = new Map(
  CONTENT_SECURITY_POLICY.split("; ").map((directive) => {
    const [name = "", ...values] = directive.split(" ");
    return [name, values] as const;
  }),
);

test("nothing is permitted by default", () => {
  assert.deepEqual(directives.get("default-src"), ["'none'"]);
});

test("each source is the page itself, and the registry only for data", () => {
  const permitted = new Set(["'self'", "'none'", "'wasm-unsafe-eval'"]);
  for (const [name, values] of directives)
    if (name.endsWith("-src"))
      for (const value of values)
        assert.ok(
          permitted.has(value) ||
            (name === "connect-src" && [REGISTRY, ARCHIVES].includes(value)),
          `${name} permits ${value}`,
        );
});

test("text cannot become code or markup", () => {
  assert.deepEqual(directives.get("require-trusted-types-for"), ["'script'"]);
  assert.deepEqual(directives.get("trusted-types"), ["'none'"]);
});
