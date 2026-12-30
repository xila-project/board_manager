# 0007. Copy the files of one pinned release

- Status: Accepted
- Date: 2026-12-28
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: Platforms publishes `boards.json`, the first release v0.1.0, or signed firmware ([package_manager#115](https://github.com/xila-project/package_manager/issues/115))

## Context

The browser must read the firmware from the address of the page. The answers of GitHub for a release file have no `Access-Control-Allow-Origin` header, and the policy of the page permits no other address (record 0003). The website solves this with a copy at each build (its decision 0015).

## Decision

- `src/firmware/release.json` pins one release: its tag, and the name, the size and the SHA-256 digest of each file that the page needs. A reviewer sees each changed digest.
- `scripts/pin_release.ts` writes this file for a new tag. It compares each file with `SHA256SUMS` of the release and with the manifest of the board. It refuses a release whose console protocol is older than the one of the browser module (`CONSOLE_PROTOCOL` in `src/serial/console_module.ts`), or that does not name it (`console-protocol` in the file `release.json` of the release). The page can thus manage a board after it installed the release.
- `npm run build` runs `scripts/copy_release.ts` first. This script copies the files to `public/boards/<tag>/` and stops the build if a size or a digest is different. A replaced release file thus cannot reach the page.
- The script fills the firmware image of the Arduino Nano 33 BLE with `0xFF` up to the end of its partition, after the check of its digest. It writes the digest of the filled image into the manifests of the installation and of the update. The builds of 15 to 22 December 2026 had the storage at `0x80000`, and the firmware image of this release ends at `0x6b000`. Without the filling, the first 64 KiB of an old storage stay in the flash memory, with accounts and password hashes. `release.json` holds both digests.
- The tag is a part of the address. A page that is open during a publication does not mix the files of two releases.
- `src/firmware/boards.ts` lists the boards with release files. A board without release files is not on the page.
- The files for an installation and the update manifests are copied. An update uses the firmware image of the installation (record 0009).

## Impact on the design priorities

- Security: the reviewed commit fixes each byte that the page can write to a board. The page does not check a signature of the firmware.
- Duration: the filling adds 153 KB to the download and to the transfer for the Arduino.
- Maintainability: the type check and the tests need no network, because the sizes are in the repository.

## Alternatives

- The digests of the manifests only, as on the website: the build must then read the manifests before it knows the other files.
- An `erase` entry in the manifest for the old region: nanoflash supports it, but does not compare the region after the erase. It is the correct place for this rule, in the release files of Platforms. When Platforms has it, remove the filling here.
- A download by the browser from GitHub: it has no cross-origin header.

## Consequences

- Each publication holds about 24 MB of files. A new development release needs a pull request that runs `mise run release:pin <tag>`.
- The list of boards is a copy of the list of Platforms until Platforms publishes `boards.json`.
