# 0002. Write the page with TypeScript, Preact and Vite

- Status: Accepted. [Record 0013](0013-use-react-and-the-shared-components.md) supersedes the parts about Preact and the style sheets
- Date: 2026-12-28
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: The page grows over its size limit, or Preact stops receiving maintenance

## Context

The board manager is one page with much state: the board, its applications, the operations that run, and the dialogs. It shows text that comes from a board and from a registry. Few people maintain it.

## Decision

- **TypeScript** with the strict options. Node.js 24 runs the scripts and the unit tests without a compilation, so the code uses only the syntax that Node.js can remove.
- **Preact** draws the views. It writes each value as a text node. It is one package without dependencies.
- **Vite** builds static files. The build needs no plugin for Preact.
- **Playwright** and axe test the built page. The test runner of Node.js runs the unit tests.
- The style sheets are plain CSS with the design tokens of the website.

Each version is exact and at least seven days old, because a harmful version is usually found and removed in its first days. The age does not apply to a package that the maintainer of this repository publishes, such as nanoflash: the maintainer knows what the version contains. npm runs no installation script.

## Impact on the design priorities

- Page size: 6.7 KB of JavaScript with gzip for the first view, of which Preact is the largest part.
- Security: one package runs in the page before a firmware operation.
- Maintainability: no code to keep the document and the state the same.

## Alternatives that were rejected

- **No library.** It removes one dependency and adds about 500 to 800 lines (estimate). Each line that writes text into the page then needs a review.
- **Astro**, as the website. It is made for documents and has a large tree of build dependencies.
- **Vitest.** The test runner of Node.js covers the unit tests, so the lockfile stays small.
