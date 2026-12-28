// Copies the files of the release in src/firmware/release.json to
// public/boards/, so that the page reads them from its own address. A browser
// cannot read them from GitHub: the answers have no
// Access-Control-Allow-Origin header.
import path from "node:path";

import { BOARDS } from "../src/firmware/boards.ts";
import { RELEASE } from "../src/firmware/release.ts";
import { checkUpdates, copyRelease, selectSource } from "./release_files.ts";

const { repository, tag } = RELEASE;
const directory = path.join(import.meta.dirname, "..", "public", "boards", tag);
const count = await copyRelease(
  RELEASE,
  selectSource(repository, tag),
  directory,
);
await checkUpdates(RELEASE, BOARDS, directory);
console.log(`${tag}: ${count} files copied`);
