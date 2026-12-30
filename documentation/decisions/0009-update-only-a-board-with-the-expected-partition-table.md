# 0009. Update only a board with the expected partition table

- Status: Accepted (supersedes 0008)
- Date: 2026-12-28
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: each new pinned release, or a new partition table of the WT32-SC01 Plus

## Context

An update writes only the firmware and keeps the accounts, applications and files. Record 0008 offered no update, because the page could not see the layout of the flash memory of a board. nanoflash now compares the partition table of an Espressif board with the expected bytes, after the connection and before the first erase.

An equal table is necessary, but not sufficient. The WT32-SC01 has the same table since 7 December 2026, and the WT32-SC01 Plus had one table from 20 to 28 December. The release of 28 December has another format of the stored records ([Core record 0438](https://github.com/xila-project/core/blob/main/documentation/decisions/0438-version-the-stored-records.md)). The ESP32 generic board had the same rows on 22 and 28 December at two places of the flash memory, so an old table can stay at the new place. With an older storage, the firmware stops the start and does not change the storage. No function of nanoflash shows the storage format. The release of 30 December is the first one that names it. It has the storage format of 28 December and a new table for the WT32-SC01 Plus (layout revision 3, [Platforms record 0117](https://github.com/xila-project/platforms/blob/main/documentation/decisions/0117-code-store-partition-on-the-wt32-sc01-plus.md)).

## Decision

- The page offers an update beside the installation. The two have separate questions.
- `scripts/pin_release.ts` makes the expected table from the layout file of the release, with the function of nanoflash that also makes the table of an installation. `release.json` holds its offset and its rows. Each build makes the table again and compares it.
- The build refuses an update manifest that writes more than one image, writes it to another place than the firmware partition, or erases more than `update-state`. It also refuses an image that is larger than its partition, because nanoflash has no layout in an update and cannot see this. The page can thus say that the accounts, applications, files and settings stay.
- If the table is different or not readable, nothing is changed. The page never starts an installation by itself. After a different table, it offers the installation, which asks its own question with the name of the board.
- `storageSince` in `src/firmware/boards.ts` is the day of the first release whose storage the pinned release can read. A board has it if an earlier release has the same table and another storage format. The page then asks the user to confirm the build date, which Xila shows in Settings, About, only on a board with a screen. Without a screen, the page asks for the date in the name of the installed release. After a failure, "Try again" asks again, because another board is possibly on the port. Look at this value when you pin a release. If the pinned release and the new one name different storage formats, `release:pin` refuses the new release until each board with an equal table has a later `storageSince`.
- If the release names its storage format (`storage-format` in the file `release.json` of the release) and the page has the browser module (record 0010), the page asks the firmware on the selected port for its number, directly before the update, because another board can come on the same bridge. Equal numbers: the update starts without the question about the build date. Different numbers: the page writes nothing and offers the installation. If the board gives no number, the page asks the question about the build date, then writes to the same port. A board with the release of 28 December or an earlier one gives no number.
- An update can replace a newer firmware with an older one, because the page cannot read the version before it writes. The question says this, with the build date of the release.
- The list of ports has only the USB identifiers of the manifest. For a board with a serial bridge, it has the vendor of its bridge or the vendors of the usual bridges (`src/firmware/boards.ts`). If the user selects no port, a second button, Show all ports, starts the same operation without a filter, because a board can have another bridge. This choice stays until the window closes. An update asks its question again before this.
- The Arduino Nano 33 BLE is an exception: it has no partition table, so nanoflash compares only its chip. Its storage moved on 28 December. On a board with the earlier layout, the update writes over the start of the old storage, and the new firmware finds no file system at the new place and formats it. The page thus asks for the build date, says that a wrong answer deletes the accounts and the files, and says that it cannot find a wrong answer. The firmware of this board has no console protocol, so the page cannot ask it and always asks the user, before it opens the port. If a later firmware has the protocol, the page also compares the layout that the firmware names (`flashLayout`) with the layout file of the release, because the number of the storage format does not show that the storage moved. The build refuses an update without a partition table for a board without `storageSince`. It also refuses an update manifest of such a board that has another layout than the installation, writes another partition than the firmware or erases a region.
- `withoutConsole` in `src/firmware/boards.ts` marks a board whose firmware has no console protocol: the Arduino Nano 33 BLE and the ESP32-C3 generic board. The page does not ask such a board for its storage format and does not offer the connection after a write. Only a firmware with the protocol holds the digest of its flash layout as text. `release:pin` and each build look for this digest in the firmware image, and refuse a wrong value.
- nanoflash tells if it changed the flash memory (`flashChanged`). The page does not have a list of errors for this any more.

## Impact on the design priorities

- Security and stability: nanoflash refuses a wrong table before the first erase. A stop during the write leaves a board that possibly does not start, but its table and its storage do not change, so the user can repeat the update.
- Maintainability: the table comes from the layout file. A person must look at one value, `storageSince`, for each release.

## Alternatives

- A file with the table in the Platforms release: not necessary, because the layout file and nanoflash give the same bytes.
- No question about the build date: the owner of a WT32-SC01 with the build of 22 December gets a board that does not start, without a warning.
- The number that the view "Your board" read earlier: another board is possibly on the port now.
- No update for the Arduino Nano 33 BLE: the page did this until it had to replace the board flasher of the website, which has this update. The question protects the user better than the text of the board flasher, because the button needs the answer.
- No update before the storage format is known: safe, but it also refuses the boards on which the update works.
- An update that also writes a new partition table: nanoflash refuses it. See the consequences.

## Consequences

- The number of the storage format belongs to the firmware, not to the content of the storage. If the board does not start, the page cannot read the number.
- A board that does not answer delays the question about the build date by 30 seconds.
- A wrong confirmation of the build date gives a board that does not start. The files stay in the flash memory, and the earlier build can read them. On the Arduino Nano 33 BLE, a wrong confirmation deletes the files.
- An update keeps the boot loader of the board. If a release needs a new boot loader, its boards need an installation, also with an equal table.
- An update does not change the applications. An application for an earlier build possibly does not work with the new firmware.
- A WT32-SC01 Plus with a release from before 30 December has another table, so the page refuses its update. It has no `storageSince`, because no earlier release has the new table. The page says this beside the update, before the user starts, and names the guide of Platforms that keeps the files of the release of 28 December.
- Platforms names a layout by the SHA-256 digest of its table with the padding (3,072 bytes). A test compares the table of the WT32-SC01 Plus with the digest that Platforms records.
