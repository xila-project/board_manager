# Xila board manager

A web application that manages one [Xila](https://www.xila.dev) board through a USB cable.

## Functions

| Function                                                  | Real board | Demonstration |
| --------------------------------------------------------- | ---------- | ------------- |
| Install the firmware, which erases the accounts and files | Yes        | No            |
| Update the firmware and keep the files                    | Yes        | No            |
| Show the version of the board, and sign in                | Yes        | No            |
| List, install, update and remove applications             | Yes        | Yes           |
| Change the settings and the Wi-Fi network, and restart    | Yes        | Yes           |

The page talks to a board through the browser module of [xila-project/tools](https://github.com/xila-project/tools) ([decision record 0010](documentation/decisions/0010-connect-a-board-through-the-browser-module.md)). The board needs a firmware with [version 5 of the console protocol](https://github.com/xila-project/core/issues/1671). The firmware of the Arduino Nano 33 BLE and of the ESP32-C3 generic board does not have this protocol: the page can install and update it, but not connect to it. The page reads the applications from the package registry, and the board checks their signatures ([decision record 0011](documentation/decisions/0011-manage-a-board-with-the-module-and-the-registry.md)).

The demonstration uses a simulated board in the browser. An update needs a board with the partition table of the release ([decision record 0009](documentation/decisions/0009-update-only-a-board-with-the-expected-partition-table.md)). The Arduino Nano 33 BLE has no partition table, so only the answer of the user about the build date protects its files.

`src/firmware/boards.ts` lists the supported boards. An installation or an update needs a browser with Web Serial. The address `#firmware/<board>` selects a board, for example `#firmware/wt32-sc01-plus`. It starts no operation.

The page is static. It has no server, no account and no analytics.

## Development

[mise](https://mise.jdx.dev) installs the pinned tools.

| Command                         | Result                                       |
| ------------------------------- | -------------------------------------------- |
| `mise run dependencies:install` | Installs the locked dependencies             |
| `mise run development`          | Starts the development server                |
| `mise run build`                | Builds the page into `dist/`                 |
| `mise run release:pin <tag>`    | Pins another release of Platforms            |
| `mise run ci:format`            | Checks the format                            |
| `mise run ci:types`             | Checks the types                             |
| `mise run ci:unit-tests`        | Runs the unit tests                          |
| `mise run ci:size`              | Compares the built page with its size limits |
| `mise run ci:browser-tests`     | Tests the page of `dist/` in Chromium        |

The build downloads the files of the pinned release from GitHub. The variable `XILA_BOARD_RELEASE_DIRECTORY` selects a directory with a downloaded release instead. The digests are compared in both cases.

The browser tests need a build and Chromium. They build the page a second time into `dist-test-double/`, with a test double of the browser module. `npx playwright install chromium --only-shell` downloads the version that the tests pin. The variable `XILA_CHROMIUM_PATH` selects an installed Chromium instead.

The colours, the fonts and the components come from [xila-project/web_interface](https://github.com/xila-project/web_interface), at the commit in `package.json`.

The [decision records](documentation/decisions/README.md) explain the design.

## License

[Apache License 2.0](LICENSE). The fonts have the [SIL Open Font License](https://github.com/xila-project/web_interface/tree/main/src/fonts).
