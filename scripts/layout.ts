// Reads a layout file of Platforms with the functions of nanoflash that also
// make the partition table of an installation.
import fs from "node:fs";

import { checkLayout, writeLayout, type PartitionReport } from "nanoflash";

// nanoflash loads its module with `fetch`, which does not read a file in
// Node.js. This gives it the bytes before its first call.
const modules = new URL("./wasm/", import.meta.resolve("nanoflash"));
const { initSync } = (await import(
  new URL("nanoflash_core.js", modules).href
)) as { initSync(options: { module: Uint8Array }): void };
initSync({
  module: fs.readFileSync(new URL("nanoflash_core_bg.wasm", modules)),
});

export interface Layout {
  readonly partitions: readonly PartitionReport[];
  /** The partition table for an Espressif board: 3072 bytes, with its padding. */
  readonly table: Uint8Array | undefined;
}

export async function readLayout(text: string): Promise<Layout> {
  const { partitions } = await checkLayout(text);
  const hasTable = partitions.some(({ role }) => role === "partition-table");
  return {
    partitions,
    table: hasTable ? await writeLayout(text, "espressif") : undefined,
  };
}
