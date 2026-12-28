// Writes src/firmware/release.json for one release of Platforms:
// node scripts/pin_release.ts development-2026-12-28-1fca2bf7b8
import fs from "node:fs";

import { BOARDS } from "../src/firmware/boards.ts";
import { readTag, RELEASE } from "../src/firmware/release.ts";
import {
  checkStorageChange,
  describeRelease,
  selectSource,
} from "./release_files.ts";

const [tag] = process.argv.slice(2);
if (tag === undefined) throw new Error("give the tag of a release");
readTag(tag);
const { repository, storageFormat } = RELEASE;
const release = await describeRelease(
  repository,
  tag,
  BOARDS,
  selectSource(repository, tag),
);
checkStorageChange(RELEASE, release, BOARDS);
fs.writeFileSync(
  new URL("../src/firmware/release.json", import.meta.url),
  `${JSON.stringify(release, null, 2)}\n`,
);
console.log(`${tag}: ${BOARDS.length} boards`);
for (const { name, storageSince } of BOARDS)
  if (storageSince) console.log(`${name}: storage since ${storageSince}`);
console.log(
  `Storage format: ${release.storageFormat ?? "unknown"}, before: ${storageFormat ?? "unknown"}. If one is unknown, look at storageSince (record 0009).`,
);
