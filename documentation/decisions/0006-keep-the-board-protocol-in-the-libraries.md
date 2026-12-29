# 0006. Keep the board protocol in the libraries

- Status: Accepted
- Date: 2026-12-28
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: The page needs an operation that the `xila` command does not have, or a library cannot run in a browser

## Context

The `xila` command of [xila-project/tools](https://github.com/xila-project/tools) and this page do the same operations on a board. If each one has its own code for the protocol, a correction in one is missing in the other, and a board gets two different behaviours to support.

## Decision

- The page holds no code of a board protocol. Frames, versions, sign-in, file transfer and repeats are in the Rust library `xila-tools-console` of `xila-project/tools`, compiled to WebAssembly. The page writes firmware only with `nanoflash`.
- `src/board/board.ts` is an interface with two implementations: the simulated board, and a thin adapter around that library (`src/serial/serial_board.ts`, [record 0011](0011-manage-a-board-with-the-module-and-the-registry.md)).
- Each operation of the page on a board is also possible with `xila device`. If the page needs a new operation, add it to the library and to the command first.
- The page owns the screens, the simulated board and the catalogue.

The facts that come from a protocol or from a board also stay behind the interface: the storage that an installation needs (`necessaryStorage`) and the limits of the settings (`checkSettings`). The simulated board has its own values in `src/board/simulated/limits.ts`. The adapter takes them from the library. The library does not give the necessary storage yet, so the page does not show it.

## Impact on the design priorities

- Security: the code that signs in and checks answers exists one time, with one set of tests.
- Maintainability: a new protocol version changes the library and not the views.

## Alternatives

- A protocol client in TypeScript: smaller to download, but a second implementation to test and correct.
- A page that starts the `xila` command: a browser cannot do this without a program on the computer.

## Consequences

- A function that a library does not have is not in the page, also when the page could do it with a small amount of code.
- The WebAssembly files make the download larger. They load only for an operation on a board.
