# Xila board manager

A web application that manages one [Xila](https://www.xila.dev) board through a USB cable.

Status: in development. No version is published yet. To install Xila on a board today, use the [board flasher](https://www.xila.dev/board-flasher/).

## Purpose

- Install and update the firmware of a board.
- List, add and remove applications, also when the board has no network.
- Change settings.
- Try a simulated board without hardware.

The page is static. It has no server, no account and no analytics. The browser speaks to the board with Web Serial.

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

The browser tests need a build and Chromium. `npx playwright install chromium --only-shell` downloads the version that the tests pin. The variable `XILA_CHROMIUM_PATH` selects an installed Chromium instead.

The [decision records](documentation/decisions/README.md) explain the design.

## License

[Apache License 2.0](LICENSE). The fonts have the [SIL Open Font License](src/assets/fonts/).
