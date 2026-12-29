import { createHash } from "node:crypto";

import { expect, test } from "@playwright/test";

import { createFalseRegistry } from "../registry/false_registry.ts";
import { collectErrors, useRegistry } from "./helpers.ts";

const RECORDS = "/configuration/system/packages/installed";
const NAME = "dev.xila.clock";
const ARCHIVE = new Uint8Array(3000);
const DIGEST = createHash("sha256").update(ARCHIVE).digest("hex");
const PACKAGE_KEY = {
  generation: 1,
  public_key: `ed25519:WG${"Zm".repeat(20)}Y=`,
};
const recordOf = (version: string, digest: string) =>
  JSON.stringify({
    format_version: 3,
    repository: "xila",
    name: NAME,
    version,
    archive_sha256: digest,
    package_key: PACKAGE_KEY,
  });
const CLOCK = {
  name: NAME,
  version: "0.6.1",
  changes: {
    format_version: 5,
    target: "wasm32-wasip1",
    xila_version: "0.1",
    capabilities: [],
    metadata: null,
    package_key: PACKAGE_KEY,
    archive: {
      url: `https://xila-project.github.io/applications/packages/${NAME}/0.6.1/${NAME}.xpk`,
      sha256: DIGEST,
      size: ARCHIVE.length,
    },
  },
};

/**
 * A port with the frames of a board, for the published module. It knows only the
 * requests of this test. The tests of `tools` have the complete protocol. An
 * installation with a consent changes the file at `path` from `before` to `after`.
 */
function createFramePort(
  path: string,
  before: string,
  after: string,
): SerialPort {
  const encode = (text: string) => [...new TextEncoder().encode(text)];
  const little = (value: number, size: number) =>
    Array.from({ length: size }, (_, index) => (value / 256 ** index) & 255);
  const field = (bytes: number[]) => [...little(bytes.length, 2), ...bytes];
  const sum = (bytes: number[]) => {
    let value = -1;
    for (const byte of bytes) {
      value ^= byte;
      for (let bit = 0; bit < 8; bit += 1)
        value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    }
    return ~value >>> 0;
  };
  const DONE = [0x82];
  const directories = new Set([path.replace(/\/[^/]+$/, ""), "/data/system"]);
  const files = new Map([[path, encode(before)]]);
  let target = "";
  let received: number[] = [];
  let state = 1;
  let input: ReadableStreamDefaultController<Uint8Array>;
  const statistics = (name: string) =>
    directories.has(name)
      ? [1, ...little(0, 8)]
      : [0, ...little(files.get(name)?.length ?? 0, 8)];
  const run = (program: string, values: string[]) => {
    const [command, name = ""] = (values[1] ?? "").split(" ");
    if (command === "mkdir") directories.add(name);
    if (command === "rm") files.delete(name);
    const isRefused =
      program === "package" && !values.includes("--allow-services");
    if (program === "package" && !isRefused) files.set(path, encode(after));
    const output = encode(isRefused ? `clock-service` : "");
    return [
      DONE,
      ...(isRefused ? [[0x86, ...field(output)]] : []),
      [0x88, ...little(isRefused ? 7 : 0, 4), ...little(output.length, 4)],
    ];
  };
  const answersTo = async (
    kind: number,
    body: number[],
  ): Promise<number[][]> => {
    if (kind === 0x0c) state = 4;
    if (kind === 0x01 || kind === 0x0c)
      return [[0x81, 5, state, ...little(512, 2), 1]];
    if (kind === 0x0b)
      return [
        [0x8a, 1, ...field(encode("wt32-sc01-plus"))],
        [0x8a, 9, ...field(encode("1900000"))],
        DONE,
      ];
    let offset = 0;
    const take = () => {
      const start = offset + 2;
      offset = start + (body[offset] ?? 0) + 256 * (body[offset + 1] ?? 0);
      return body.slice(start, offset);
    };
    if (kind === 0x06) {
      received.push(...take());
      return [DONE];
    }
    if (kind === 0x07) {
      files.set(target, received);
      return [DONE];
    }
    const name = String.fromCharCode(...take());
    const content = files.get(name);
    if (kind === 0x05) {
      [target, received] = [name, []];
      return [DONE];
    }
    if (kind === 0x09)
      return run(name, String.fromCharCode(...take()).split("\0"));
    if (!content && !directories.has(name)) return [[0x83, 1, ...field([])]];
    if (kind === 0x02) return [[0x84, ...statistics(name)]];
    if (kind === 0x03)
      return [
        ...[...directories, ...files.keys()]
          .filter((child) => child.replace(/\/[^/]+$/, "") === name)
          .map((child) => [
            0x85,
            ...statistics(child),
            ...field(encode(child.slice(name.length + 1))),
          ]),
        DONE,
      ];
    if (kind === 0x04 && content) {
      const bytes = Uint8Array.from(content);
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      return [
        [0x86, ...field(content)],
        [0x87, 1, ...new Uint8Array(digest)],
      ];
    }
    if (kind === 0x08) {
      directories.delete(name);
      files.delete(name);
      return [DONE];
    }
    return [[0x83, 2, ...field(encode(`request ${kind}`))]];
  };
  let line = "";
  const receive = async (text: string) => {
    if (!text.startsWith("~XC")) return;
    const [number = 0, kind = 0, ...body] = atob(text.slice(3))
      .split("")
      .map((letter) => letter.charCodeAt(0));
    for (const answer of await answersTo(kind, body)) {
      const frame = [number, ...answer];
      const bytes = String.fromCharCode(...frame, ...little(sum(frame), 4));
      input.enqueue(new TextEncoder().encode(`~XC${btoa(bytes)}\n`));
    }
  };
  const port = {
    readable: null as ReadableStream | null,
    writable: null as WritableStream | null,
    getInfo: () => ({}),
    setSignals: () => Promise.resolve(),
    open() {
      port.readable = new ReadableStream({
        start: (controller) => void (input = controller),
      });
      port.writable = new WritableStream<Uint8Array>({
        async write(bytes) {
          const lines = (line + new TextDecoder().decode(bytes)).split("\n");
          line = lines.pop() ?? "";
          for (const text of lines) await receive(text);
        },
      });
      return Promise.resolve();
    },
    close() {
      port.readable = port.writable = null;
      return Promise.resolve();
    },
  };
  return port as unknown as SerialPort;
}

test("the published module signs in, updates an application and refuses a setting", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const addresses: string[] = [];
  page.on("request", (request) => addresses.push(request.url()));
  await useRegistry(page, createFalseRegistry([CLOCK]));
  const values = [
    `${RECORDS}/${NAME}.json`,
    recordOf("0.5.0", "0".repeat(64)),
    recordOf(CLOCK.version, DIGEST),
  ].map((value) => JSON.stringify(value));
  await page.addInitScript(`{
    const port = (${createFramePort.toString()})(${values.join()});
    const serial = { requestPort: () => Promise.resolve(port) };
    Object.defineProperty(navigator, "serial", { value: serial });
  }`);
  await page.goto("/");
  await page.getByRole("link", { name: "Connect a board" }).click();
  await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
  // The module is large, so it waits for a board.
  expect(addresses.filter((name) => name.includes("xila_tools"))).toEqual([]);
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByLabel("User name").fill("alix");
  await page.getByLabel("Password", { exact: true }).fill("a secret");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Applications", exact: true }).click();
  await expect(page.getByText("0.6.1 available")).toBeVisible();
  await expect(page.getByText("1 installed, 1.9 MB")).toBeVisible();
  await page.getByRole("button", { name: "Update Clock" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Update" }).click();
  await expect(dialog.getByRole("alert")).toContainText("clock-service");
  await dialog.getByRole("button", { name: "Accept and install" }).click();
  await expect(page.locator(".notice")).toHaveText("Clock 0.6.1 is installed.");
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  // The rule comes from the module, before it sends anything.
  await page.getByLabel("Name of the board").fill("not a name");
  await page.getByRole("button", { name: "Save the settings" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("The rule is:");
  await expect(dialog.locator(".detail")).not.toBeEmpty();
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByLabel("Name of the network").fill("Garden");
  await page.getByLabel("Password of the network").fill("short");
  await page.getByRole("button", { name: "Save the network" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.locator(".detail")).toContainText("8 to 63");
  expect(errors.filter((text) => !text.includes("404"))).toEqual([]);
});
