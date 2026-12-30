# 0013. Use React and the shared components of the web interface

- Status: Accepted
- Date: 2026-12-30
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: The script of the page grows over its size limit, or Base UI needs a style element, a Trusted Types policy or an installation script

## Context

The website, the board manager and the playground must look and work the same. Each one had its own copy of the colours, the fonts, the buttons and the windows. [`web_interface`](https://github.com/xila-project/web_interface) now holds them one time. Its components are shadcn/ui on Base UI, and they need React. [Record 0002](0002-typescript-preact-and-vite.md) selected Preact and plain CSS for this page.

## Decision

- **React** draws the views in place of Preact. It also writes each value as a text node.
- **`xila-web-interface`** gives the colours, the fonts, the header, the footer, the window of an operation, the buttons, the inputs and the bars. `src/styles.css` holds only what this page adds.
- npm installs the package from GitHub at a full commit. `.npmrc` permits a Git source only for a package that `package.json` names (`allow-git=root`). npm does not check the integrity value of a Git dependency in the lockfile, so the full commit is the protection. The maintainer of this repository publishes the package, so its age does not matter (record 0002). The age of its dependencies does.
- `public/page.js` is a link to the script of the package that sets the theme before the first drawing. The build copies its content.

The other parts of record 0002 stay: TypeScript, Vite, Playwright, axe and the test runner of Node.js.

### Rules that these components need

- **Policy of the page.** Base UI can write a `<style>` element, and the policy of [record 0003](0003-protect-the-code-of-the-page.md) refuses it. `PolicyProvider` around the application stops this. The policy did not change.
- **Passwords.** `Field.Root` and `Form` of Base UI copy the value of an input into their state. An input of a password is never in one of them. React keeps a copy of the value of each input on its element. The page empties an input through this element, which also empties the copy. So [record 0010](0010-connect-a-board-through-the-browser-module.md) stays true.
- **List of the time zones.** It is a `<select>` of the browser. It has more than 400 entries, and in the frame of the website the browser puts its list in the visible part.
- **Log.** It is a `<details>` of the browser. It needs no script.
- **Windows.** A window is not in the element of its view, so a hidden view does not hide it. `BoardPart` and `OperationDialog` have `isHidden` for this: a question closes, and an operation that runs shows its state again with the view.

## Impact on the design priorities

- RAM, flash memory and CPU time of the device: none.
- Page size: the table gives the size with gzip, measured on 2026-12-30.
- Security: React, Base UI and their dependencies run in the page before a firmware operation. Before, it was one package. Exact versions, the full commit, the lockfile, the review of each update and the policy of the page stay the protection.
- Maintainability: this repository has fewer lines, and a correction of a component is in one place.

| Part                       | Before  | After    |
| -------------------------- | ------- | -------- |
| Scripts of the start view  | 39.6 KB | 149.9 KB |
| Styles                     | 3.6 KB  | 13.8 KB  |
| Page and styles, all files | 52.6 KB | 172.2 KB |

## Alternatives that were rejected

- **Preact with its layer for React.** The page stays smaller. Base UI and `web_interface` are not tested with it, and an error would show in a window that asks before a board is erased.
- **Only the styles of the package.** This page keeps its own window, inputs and header. The other pages then get none of its corrections.
- **A copy of the components in this repository**, as shadcn/ui proposes. Each project then changes its copy.
