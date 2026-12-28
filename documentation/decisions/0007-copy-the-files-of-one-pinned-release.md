# 0007. Copy the files of one pinned release

- Status: Accepted
- Date: 2026-12-28
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: Platforms publishes `boards.json`, the first release v0.1.0, or signed firmware ([package_manager#115](https://github.com/xila-project/package_manager/issues/115))

## Context

The browser must read the firmware from the address of the page. The answers of GitHub for a release file have no `Access-Control-Allow-Origin` header, and the policy of the page permits no other address (record 0003). The website solves this with a copy at each build (its decision 0015).

## Decision

- `src/firmware/release.json` pins one release: its tag, and the name, the size and the SHA-256 digest of each file that the page needs. A reviewer sees each changed digest.
- `scripts/pin_release.ts` writes this file for a new tag. It compares each file with `SHA256SUMS` of the release and with the manifest of the board.
- `npm run build` runs `scripts/copy_release.ts` first. This script copies the files to `public/boards/<tag>/` and stops the build if a size or a digest is different. A replaced release file thus cannot reach the page.
- The tag is a part of the address. A page that is open during a publication does not mix the files of two releases.
- `src/firmware/boards.ts` lists the boards with release files. A board without release files is not on the page.
- Only the files for a new installation are copied, because the page offers no update (record 0008).

## Impact on the design priorities

- Security: the reviewed commit fixes each byte that the page can write to a board. The page does not check a signature of the firmware.
- Maintainability: the type check and the tests need no network, because the sizes are in the repository.

## Alternatives

- The digests of the manifests only, as on the website: the build must then read the manifests before it knows the other files.
- A download by the browser from GitHub: it has no cross-origin header.

## Consequences

- Each publication holds about 23 MB of files. A new development release needs a pull request that runs `mise run release:pin <tag>`.
- The list of boards is a copy of the list of Platforms until Platforms publishes `boards.json`.
