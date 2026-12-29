# 0011. Manage a board with the browser module and the package registry

- Status: Accepted
- Date: 2026-12-29
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: the browser module gets a release, the registry gets another address or a list of its files, or the module gives the size of an installation

## Context

The browser module of `xila-project/tools` now has one method, `manage(operation)`, that manages the applications and the settings of a board and restarts it. It holds each rule and each sequence. It does not download anything: the page gives it the archive of the application and the signed files of the registry.

The module has no release. Continuous integration of `tools` keeps its files as an artifact, which only a signed-in user can download.

## Decision

- **Copy of the module.** The files of the module are in `src/serial/xila_tools_browser/`, with the commit of `tools` and the digest of its archive. They replace the types that record 0010 copied by hand. The page loads them only when the user connects a board, or when an update reads the storage format of a board.
- **Registry.** `src/registry/` reads the index, the entries and the archives directly from `https://registry.xila.dev/` and `https://xila-project.github.io/applications/packages/`. The policy of the page permits these two addresses in `connect-src` and no other one. Both servers permit requests from each site.
- **Signatures.** The page checks no signature and no digest. It sends the signed files, and the board checks them with its root key. The page uses the registry only to show the names and to select the files. It reads each file with a limit for its size and its time, and it sends at most the 32 newest versions of the root file. An entry that is missing or not correct is not in the list: it does not hide the other applications.
- **Privacy.** A request to the registry starts only after the sign-in to a board. It has no referrer. The two servers see the address of the user and the application that the user installs.
- **One interface.** `SimulatedBoard` and `SerialBoard` implement `Board` in `src/board/board.ts`, and the same views show both.
- **Services.** The first transfer never has a consent. If the application needs one, the board refuses the installation and describes what it does: the program, the network rights and a warning for a native program. It also does this when an update asks for more. The page shows this message, and only when it is complete. After the consent, the page sends the same bytes again from its memory, so the user installs what the board described.
- **After an installation.** The page reads the list of the board again and compares the digest in the origin record with the digest of the registry. It reports another digest as an error. It also reads the list again after an operation that failed.
- **Failure.** Each error code has one text in `src/locales/english.ts`. A failure offers the operation that solves it: recovery, removal, or the update of the firmware. The text that the board wrote is in the log of the window, as text.
- **Settings.** The page sends only the settings that the user changed. It has no rule for a value: the module refuses an incorrect value before it sends anything, and the page shows the rule of the module. The board uses a value after a restart, and the settings show a reminder until the restart.
- **Password of a network.** The rules of record 0010 are valid for it: it is only in its input, and the page empties this input when the user starts the operation. A network without a password needs its own check box and its own question, because an empty input can be a mistake.
- **Unknown result.** When the connection stops while the page writes a setting, the page says that the result is not known and asks the user to save again. The module permits this, because it writes the same content.
- **Restart.** The board answers the order, then has 5 seconds to stop its programs, so an answer after the order does not prove a restart. The page waits at most 15 seconds until the port goes away or the board does not answer for 2 seconds. Only after that does it look for the board again, for 30 seconds. The page keeps the list of the permitted ports from before the restart. A port of this list is never the board, except its own port. A new port counts only with the same USB identifiers. If more than one is possible, the user selects the board.
- **One request at a time.** `BoardSession` puts the requests in a queue, because the module refuses a second one.

## Impact on the design priorities

- RAM, flash memory and CPU time of the device: none. The board does the same work as for `xila device`.
- Security: the page can now read data from two addresses. A script from these addresses stays refused (`script-src 'self'`). A person who controls an address can show an incorrect name or version, but cannot install an application without the keys. The page now handles the password of a network, and it keeps no copy.
- Maintainability: a copy of 192 KB of generated code. A change of the module needs a new copy.

## Alternatives

- A download of the module during the build, as for the firmware (record 0007): this needs a release of `tools`. It is the better way when a release exists.
- A build of the module in this repository: each build then needs the Rust tools and a checkout of `tools`.
- A copy of the registry in the page: the page then offers old versions, and a withdrawn version stays available until the next publication.
- The names of the services from the manifest in the archive, before the transfer: one transfer less. But the page then needs a reader for the archive, and these names do not show the program or the network rights.
- A check of the signatures in the page: a second implementation, and the board must check them in all cases.

## Limits

- The registry has no list of the earlier versions of its root file. The page reads them from the newest to the first one that is missing.
- The module does not give the storage that an installation needs. The page shows the size of the archive only, and the board refuses an application that does not fit.
- An application that needs a consent goes through the cable two times.
- The message of the board names the option `--allow-services` of its command line. The page says that its button replaces this option.
- During `install`, the board gives no progress. The page shows the step without a percentage and offers no button to stop.
- The page cannot see if the board has Wi-Fi, or if the password of a network is correct.
- A setting cannot go back to the default of the board, because the module cannot remove one.
- Icons and names for display exist only for the applications that the page knows. Another application shows its package name.
- Two boards of the same model can have the same USB identifiers. If a person connects a second permitted board while the first one restarts, the page can open the second one. It then asks for the password.
- The reminder of the restart is only in the open page. A new connection to the board does not show it.
- No test with a real board. One browser test uses the real module with a false port that answers with frames. The other tests use a test double.
