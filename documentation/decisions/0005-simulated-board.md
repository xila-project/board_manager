# 0005. Use one interface for the simulated board and the real boards

- Status: Accepted
- Date: 2026-12-28
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: The boards get protocol version 5, or the format of the registry changes

## Context

A person without a board wants to see what the page does. The website shows the page in a frame, where a serial port is not available (record 0003). Applications and settings on a connected board need protocol version 5 ([core#1671](https://github.com/xila-project/core/issues/1671)), which no board has today.

## Decision

- `Board` in `src/board/board.ts` is the only interface between the views and a board. `SimulatedBoard` implements it in memory, without a serial port and without a network.
- The demonstration uses real data: the applications, versions and sizes of the registry, and the development releases of Xila. It does not show an application or a version that does not exist.
- The simulated board is a WT32-SC01 Plus with the release of 28 December 2026. It has only the functions of this image: Wi-Fi, a time server and the names of the time zones. The WT32-SC01 has none of them in its image, so each setting of the demonstration would be false there.
- The board is in use: it has some of the applications of its image and 1.9 MB of files of the user. Thus one application does not fit, and the demonstration shows how a board refuses it.
- The simulated board refuses what a board must refuse: an application without sufficient storage, and a second operation at the same time.
- Each view of the demonstration says that no board is connected.
- The demonstration is faster than a board. The page says so. It shows no duration, because the transfer through the USB port of the chip is not measured.

## Impact on the design priorities

- Security: the demonstration needs no port, no network and no registry key.
- Maintainability: the views exist one time. The same views serve the demonstration and, later, a connected board.

## Alternatives

- Recorded answers of a board: they show one sequence only, and a person cannot select another action.
- Data from the registry at each visit: the page must then verify the signatures of the registry, and it contacts another site.

## Consequences

- `SerialBoard` is the second implementation, for the applications ([record 0011](0011-manage-a-board-with-the-module-and-the-registry.md)).
- The data is a copy of 28 December 2026. A person must update it by hand.
