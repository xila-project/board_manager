# The page in the frame of the website

`https://www.xila.dev/board-flasher/` shows the complete page in a frame. This document is for the author of that page. [Record 0012](decisions/0012-show-the-complete-page-in-the-website.md) gives the reasons.

## The frame

```html
<iframe
  src="https://board.xila.dev/#firmware"
  title="Xila board manager"
  allow="serial https://board.xila.dev"
></iframe>
```

- The page around the frame has the origin `https://www.xila.dev`, and is not in a frame itself. In each other case, the frame shows only the demonstration.
- Do not use `sandbox`. Do not use `referrerpolicy` with the value `no-referrer` or `same-origin`. The HTML standard then hides the origin of the page from the frame ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Location/ancestorOrigins)), and the frame shows only the demonstration. Chromium 156 still gives the origin with both values, but another browser or version can follow the standard.
- The fragment selects the view and the board, for example `#firmware/wt32-sc01-plus`. It starts nothing.
- Start with a height of 640 pixels.
- Do not remove or load the frame again while the user works in it.
- The page around the frame runs no script of another host (record 0012).

## Messages

Each side sends with the exact origin of the other side. Each side ignores a message with another origin, another `event.source`, another type or another value.

| Sender      | Message                                                                                                | When                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| The frame   | `{ type: "xila-board-manager-height", height: 1240 }`                                                  | At the start, and after each change of the height           |
| The frame   | `{ type: "xila-board-manager-result", action: "install", board: "wt32-sc01-plus", result: "success" }` | At the end of an installation or an update                  |
| The website | `{ type: "xila-board-manager-theme", theme: "light" }`                                                 | After the first message of the frame, and after each change |

- `height` is a whole number of CSS pixels, and at least 640. Set a maximum: a frame that is not high enough scrolls itself.
- `theme` is `"light"` or `"dark"`. The frame does not store it. Before the first message, the frame shows the theme that the user selected on the complete page, or the theme of the system.
- `action` is `"install"` or `"update"`. `board` is an identifier of `src/firmware/boards.ts`. `result` is `"success"`, `"failure"` or `"cancelled"`.
- Each try gives at most one result. `"cancelled"` means that the user started the operation, then selected no port or closed the window at a request for another step. `"failure"` includes an update that the page refused before it wrote. No result comes from a question that the user closes before the start, from a page that closes, or from a new address at a request for another step, for example with the Back button.
- A result has no other data: nothing about the board, its accounts, its network or its files, and no text of an error.
- No message connects, signs in, installs, erases or confirms. Do not add such a message.
- The demonstration in a frame of another site sends and reads no message.

## Layout

- The frame has no page header, footer, theme button or outer margin. It keeps 6 pixels at each side for the outline of the focus. The background has the same colour as the website.
- The title of a view is a heading of level 2, because the website has the main title.
- An operation first moves its button to the lower edge of the view, or to the upper edge if the button is near the start of the frame, then opens its window in the part of the frame that the user sees. It leaves up to 80 pixels free for a header that covers the frame.
- A new view moves the page to the start of the frame.
- While a user is signed in on a board, a view outside the session needs a confirmation. If the website goes to another page or removes the frame, the session ends. The browser possibly asks before it goes to another page.
- The link "Open in a full page" keeps the view and the board. A link to another site opens in the place of the website.
