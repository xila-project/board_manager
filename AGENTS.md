# Xila board manager agent guide

This repository holds the web application that manages one Xila board through a USB cable. The rules for every Xila repository are in [`AGENTS.md` of the workspace](https://github.com/xila-project/workspace/blob/main/AGENTS.md). This file adds the rules of this repository.

Read `documentation/decisions/` before you change a design that a record covers. Add or supersede a record when you make a design choice.

## Structure

| Path                         | Content                                                                                               |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| `src/`                       | The page: TypeScript and React                                                                        |
| `src/firmware/`              | The supported boards and the pinned release                                                           |
| `src/locales/`               | Each text of the page                                                                                 |
| `src/board/`                 | The `Board` interface and the simulated board                                                         |
| `src/registry/`              | Reads the package registry and its archives                                                           |
| `src/serial/`                | Code that uses a serial port or writes to a board. The page in a frame of another site never loads it |
| `src/styles.css`             | What the page adds to the styles of `xila-web-interface`                                              |
| `configuration/`             | Plugins of the build                                                                                  |
| `scripts/`                   | Programs that run in Node.js                                                                          |
| `tests/unit/`                | Tests without a browser, with the test runner of Node.js                                              |
| `tests/browser/`             | Tests of the built page, with Playwright                                                              |
| `documentation/embedding.md` | The frame of the website and its messages                                                             |
| `documentation/decisions/`   | Decision records                                                                                      |

## Rules

- **Dependencies.** At run time, only React, `xila-web-interface` and nanoflash (record 0013). Each version is exact and at least seven days old. The age does not apply to a package of the maintainer, such as nanoflash or `xila-web-interface` (record 0002). No package runs an installation script (`.npmrc`). A new dependency needs a decision record.
- **Protocols.** No code of a board protocol in this repository (decision record 0006). A new operation goes into the library and the `xila` command first.
- **Files.** No script, font or image from another site, and no analytics. Data comes only from the package registry and its archives (decision record 0011). The policy of the page names both addresses.
- **Browser module of `tools`.** Do not change the files in `src/serial/xila_tools_browser/`. Replace all of them with a build of one commit, and write this commit and the digest in the README of the directory.
- **Text of a board or a registry.** Show it as a text node only. Do not use `innerHTML`, `dangerouslySetInnerHTML` or a Trusted Types policy.
- **Texts of the page.** Put them in `src/locales/`. A text states what the page does today. Use Simplified Technical English. Do not write marketing text.
- **Actions.** No dead button. If a function does not work on the connected board, do not show its button, and say in one sentence what works.
- **End of a session.** While a user is signed in on a board, the page asks before another view ends the session (`guardSession` in `src/route.ts`).
- **Dangerous actions.** Before the action, show the name of the board, what is erased or replaced, what stays and the duration. The button names the action. Do not use a dialog of the browser.
- **Look.** The colours, the fonts and the components come from [`xila-web-interface`](https://github.com/xila-project/web_interface). Do not add a colour here. Correct a component there, then set the new commit in `package.json`.
- **Components.** Do not remove `PolicyProvider`. Do not put a password in `Field.Root` or `Form` of Base UI (record 0013).
- **Frame of the website.** The messages are the height, the theme and the result of an installation. No message starts an action, and a result has only listed values (decision record 0012). `src/entry.ts` imports no other code.
- **Views.** Check each view at 320, 390, 768, 1024 and 1440 pixels, in both themes, with the keyboard and with reduced motion. `checkView` in `tests/browser/helpers.ts` does the measurable part.
- **Firmware.** An update always gives nanoflash the expected partition table. When you pin a release, compare its storage format with the earlier releases (`release:pin` shows the numbers, if the releases name them) and set `storageSince` in `src/firmware/boards.ts` (decision record 0009). Compare the notes about the applications in `src/locales/english.ts` with the storage images.
- **Passwords.** Only in the input element, and empty before an answer can arrive (decision record 0010). Never in a state, an address, a log or the storage of the browser.
- **Session with a board.** The tests use a false board and a test double of the browser module (`tests/console/`). Keep the double equal to the interface of `tools`, and never put it in the published page.
- **Serial ports.** The tests play recorded sessions on a false port (`tests/browser/false_serial.ts`). Do not open a real port in a test.

## Checks

Run these commands before you open a pull request:

```sh
mise run ci:format && mise run ci:types && mise run ci:unit-tests
mise run build && mise run ci:size && mise run ci:browser-tests
```
