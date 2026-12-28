# 0008. Offer only a new installation of the firmware

- Status: Superseded by [0009](0009-update-only-a-board-with-the-expected-partition-table.md)
- Date: 2026-12-28
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: nanoflash can refuse a board with another partition table before the first erase, or Platforms puts the layout in the update manifests

## Context

An update writes only the firmware and keeps the accounts, applications and files. It is correct only if the board has the layout of the flash memory that the release expects. If not, the firmware goes to a wrong place and the board does not start ([website#491](https://github.com/xila-project/website/issues/491)).

The release of 28 December 2026 changes the layout of five of the seven boards: the four generic boards and the Arduino Nano 33 BLE. The WT32-SC01 Plus changed on 22 December.

The page cannot see the layout of a connected board today:

- The update manifests of the Espressif boards hold fixed offsets and no layout.
- nanoflash 0.3.3 does not read the flash memory in a browser. Its warning `partition-table-differs` compares two files of a manifest, not the board.
- The Arduino Nano 33 BLE has no partition table in its flash memory.
- The firmware does not tell its layout before protocol version 5 ([core#1671](https://github.com/xila-project/core/issues/1671)).

## Decision

- The page offers a new installation for each board with release files. It writes the boot loader, the partition table, the firmware and the storage, so the earlier layout has no effect.
- The page offers no update, and says so in one sentence. It does not ask the user for the present version, because a wrong answer damages the installation.
- Before the installation, the page shows what is erased. The user types the name of the board.
- The check of the layout goes into nanoflash, not into the page (record 0006).

## Impact on the design priorities

- Security and stability: the page cannot write firmware to a wrong place.
- Maintainability: the page has one way to write a board.

## Alternatives

- A small client of the boot loader in TypeScript that compares the digest of the partition table. This is protocol code in the page.
- An update with a warning, as on the website: a person who does not know the layout cannot answer the warning.

## Consequences

- A person who wants to keep the files must wait for the update, or use the command line of nanoflash and compare the layout.
- When nanoflash has the check, the page adds the update for the Espressif boards. The Arduino needs the answer of the firmware.
