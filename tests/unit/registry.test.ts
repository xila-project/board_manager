import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { BoardError } from "../../src/board/board.ts";
import { Registry } from "../../src/registry/registry.ts";
import {
  createFalseRegistry,
  digestOf,
  type FalsePackage,
} from "../registry/false_registry.ts";

const CLOCK = { name: "dev.xila.clock", version: "0.10.0" };
const PACKAGES: readonly FalsePackage[] = [
  { name: "dev.xila.clock", version: "0.9.0" },
  { ...CLOCK, summary: "Shows the time." },
  { name: "dev.xila.clock", version: "0.11.0", withdrawn: "damaged" },
  { name: "dev.xila.clock", version: "1.0.0-beta" },
  { name: "org.example.other", version: "1.0.0" },
];

/** Answers each request of the page with a file of the registry. */
function useFiles(
  context: TestContext,
  files: Map<string, Uint8Array>,
  statuses: Readonly<Record<string, number>> = {},
) {
  context.mock.method(
    globalThis,
    "fetch",
    async (address: string, { signal }: RequestInit) => {
      await Promise.resolve();
      signal?.throwIfAborted();
      const content = files.get(address);
      const status = statuses[address] ?? (content ? 200 : 404);
      return new Response(content ? Buffer.from(content) : null, { status });
    },
  );
}

const REGISTRY = "https://registry.xila.dev/";
const ignore = () => undefined;

const isRegistryError = (error: unknown) =>
  error instanceof BoardError && error.kind === "registry";

test("the catalog has the latest version that the registry permits", async (context) => {
  useFiles(context, createFalseRegistry(PACKAGES));
  const catalog = await new Registry().catalog();
  assert.deepEqual(
    catalog.map(({ displayName, version }) => [displayName, version]),
    [
      ["Clock", "0.10.0"],
      ["org.example.other", "1.0.0"],
    ],
  );
  assert.equal(catalog[0]?.summary, "Shows the time.");
  assert.deepEqual(catalog[1]?.icon, { text: "Ot", color: "#545658" });
});

test("an application at another address is not in the catalog", async (context) => {
  const archive = { url: "https://foreign.example/clock.xpk", size: 1 };
  const changes = { archive: { ...archive, sha256: digestOf(CLOCK) } };
  useFiles(context, createFalseRegistry([{ ...CLOCK, changes }]));
  assert.deepEqual(await new Registry().catalog(), []);
});

test("a download has each file that the board needs, and no other file", async (context) => {
  const rotation = "rotations/dev/xila/clock/2.json";
  const other = "rotations/org/example/other/2.json";
  const files = createFalseRegistry(PACKAGES, {
    rotations: [rotation, other],
    roots: [2, 3],
  });
  useFiles(context, files);
  const registry = new Registry();
  const [entry] = await registry.catalog();
  assert.ok(entry);
  const parts: number[] = [];
  const { archive, digest, registryFiles } = await registry.download(
    entry,
    (completed) => parts.push(completed),
  );
  assert.equal(digest, digestOf(CLOCK));
  assert.equal(parts.at(-1), 1);
  assert.equal(archive.length, entry.size);
  const paths = [
    "root.json",
    "index.json",
    "packages/dev/xila/clock/0.10.0.json",
    rotation,
    "roots/3.json",
    "roots/2.json",
  ];
  assert.deepEqual(
    registryFiles.map(([path]) => path),
    paths.flatMap((path) => [path, `${path}.sig`]),
  );
});

test("a file that is too large or that is missing stops a download", async (context) => {
  const files = createFalseRegistry(PACKAGES);
  useFiles(context, files);
  const registry = new Registry();
  const [entry] = await registry.catalog();
  assert.ok(entry);
  const archive = [...files.keys()].find((name) =>
    name.includes("/0.10.0/dev.xila.clock"),
  );
  assert.ok(archive);
  files.set(archive, new Uint8Array(entry.size + 1));
  await assert.rejects(
    registry.download(entry, () => undefined),
    isRegistryError,
  );
  files.delete(archive);
  await assert.rejects(
    registry.download(entry, () => undefined),
    isRegistryError,
  );
  files.clear();
  await assert.rejects(registry.catalog(), isRegistryError);
});

test("an incorrect entry does not hide the other applications", async (context) => {
  const url =
    "https://xila-project.github.io/applications/packages/dev.xila.clock/0.10.0/dev.xila.clock.xpk";
  const sha256 = digestOf(CLOCK);
  const OTHER = { name: "org.example.other", version: "1.0.0" };
  for (const changes of [
    { archive: null },
    { archive: { url: 5, sha256, size: 1 } },
    { archive: { url, sha256: {}, size: 1 } },
    { archive: { url, sha256 } },
    { archive: { url, sha256, size: -1 } },
    { archive: { url, sha256, size: "1" } },
    { version: 5 },
    { version: "0.9.0" },
    { name: {} },
    { name: OTHER.name },
    { metadata: { summary: {} } },
  ]) {
    context.mock.restoreAll();
    useFiles(context, createFalseRegistry([{ ...CLOCK, changes }, OTHER]));
    assert.deepEqual(
      (await new Registry().catalog()).map(({ name }) => name),
      [OTHER.name],
      JSON.stringify(changes),
    );
  }
  const files = createFalseRegistry([CLOCK, OTHER]);
  const path = `${REGISTRY}packages/dev/xila/clock/0.10.0.json`;
  for (const content of ["{", "null", undefined]) {
    if (content) files.set(path, new TextEncoder().encode(content));
    else files.delete(path);
    context.mock.restoreAll();
    useFiles(context, files);
    assert.equal((await new Registry().catalog()).length, 1);
  }
});

test("a server error or the end of the time stops the catalog", async (context) => {
  const files = createFalseRegistry(PACKAGES);
  useFiles(context, files, { [`${REGISTRY}index.json`]: 500 });
  await assert.rejects(new Registry().catalog(), isRegistryError);
  context.mock.restoreAll();
  useFiles(context, files);
  context.mock.method(AbortSignal, "timeout", () => AbortSignal.abort());
  await assert.rejects(new Registry().catalog(), isRegistryError);
});

test("a file and an archive have a largest size", async (context) => {
  const large = new Uint8Array(16 * 1024 * 1024 + 1);
  const url =
    "https://xila-project.github.io/applications/packages/dev.xila.clock/0.10.0/dev.xila.clock.xpk";
  const archive = { url, sha256: digestOf(CLOCK), size: large.length };
  const files = createFalseRegistry([{ ...CLOCK, changes: { archive } }]);
  files.set(url, large);
  useFiles(context, files);
  const registry = new Registry();
  const [entry] = await registry.catalog();
  assert.ok(entry);
  await assert.rejects(registry.download(entry, ignore), isRegistryError);
  const index = files.get(`${REGISTRY}index.json`);
  assert.ok(index);
  // Spaces after the value: the content stays correct.
  files.set(
    `${REGISTRY}index.json`,
    Buffer.concat([index, Buffer.alloc(4 * 1024 * 1024, " ")]),
  );
  await assert.rejects(new Registry().catalog(), isRegistryError);
});

test("a download has at most 32 roots", async (context) => {
  const roots = Array.from({ length: 40 }, (_, index) => index + 1);
  const files = createFalseRegistry([CLOCK], { roots });
  files.set(
    `${REGISTRY}root.json`,
    new TextEncoder().encode(JSON.stringify({ version: 40 })),
  );
  useFiles(context, files);
  const registry = new Registry();
  const [entry] = await registry.catalog();
  assert.ok(entry);
  const { registryFiles } = await registry.download(entry, ignore);
  const names = registryFiles
    .map(([name]) => name)
    .filter((name) => /^roots\/\d+\.json$/.test(name));
  assert.equal(names.length, 32);
  assert.equal(names.at(-1), "roots/9.json");
});
