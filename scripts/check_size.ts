// Compares the built page with its size limits (decision record 0004).
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

interface Group {
  readonly name: string;
  /** The largest size in bytes, with gzip for the files that a server compresses. */
  readonly limit: number;
  readonly holds: (file: string) => boolean;
}

/** GitHub Pages sends these files with gzip. */
function isCompressed(file: string): boolean {
  return /\.(html|css|js|svg|wasm)$/.test(file);
}

// The first group that holds a file counts it.
const GROUPS: readonly Group[] = [
  { name: "fonts", limit: 41_000, holds: (file) => file.endsWith(".woff2") },
  {
    name: "files of the release",
    limit: 25_000_000,
    holds: (file) => file.startsWith("boards/"),
  },
  {
    name: "captures",
    limit: 45_000,
    holds: (file) => file.endsWith(".webp"),
  },
  {
    name: "nanoflash",
    limit: 520_000,
    holds: (file) => /nanoflash.*\.(wasm|js)$/.test(file),
  },
  {
    name: "browser module of tools",
    limit: 100_000,
    holds: (file) => /xila_tools_browser.*\.(wasm|js)$/.test(file),
  },
  {
    name: "page and styles",
    limit: 180_000,
    holds: isCompressed,
  },
];

const directory = path.resolve(process.argv[2] ?? "dist");
const files = fs
  .readdirSync(directory, { recursive: true, encoding: "utf8" })
  .filter((file) => fs.statSync(path.join(directory, file)).isFile());

const sizes = new Map(GROUPS.map((group) => [group, 0]));
for (const file of files) {
  const group = GROUPS.find((candidate) => candidate.holds(file));
  if (group === undefined) throw new Error(`${file} has no size limit`);
  const bytes = fs.readFileSync(path.join(directory, file));
  const size = isCompressed(file) ? gzipSync(bytes).length : bytes.length;
  sizes.set(group, (sizes.get(group) ?? 0) + size);
}

for (const [group, size] of sizes) {
  const result = size <= group.limit ? "passed" : "FAILED";
  console.log(`${result}: ${group.name}, ${size} of ${group.limit} bytes`);
  if (size > group.limit) process.exitCode = 1;
}
