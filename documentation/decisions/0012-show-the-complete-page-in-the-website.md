# 0012. Show the complete page in a frame of the website

- Status: Accepted
- Date: 2026-12-30
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: The website adds a script of another host, or the page gets another address or a host that can send HTTP headers

## Context

The complete board manager must be a part of `https://www.xila.dev/board-flasher/`. [Record 0003](0003-protect-the-code-of-the-page.md) permits only the demonstration in a frame. A `<meta>` policy cannot hold `frame-ancestors`, so the page must decide itself.

`location.ancestorOrigins` gives the origins of all the pages around a frame. The browser writes this list, and a page cannot change it ([HTML standard](https://html.spec.whatwg.org/multipage/nav-history-apis.html#dom-location-ancestororigins-dev)). Each browser with Web Serial has it ([MDN compatibility data](https://github.com/mdn/browser-compat-data), read on 30 December 2026):

| Browser                            | `ancestorOrigins` since | Web Serial since |
| ---------------------------------- | ----------------------- | ---------------- |
| Chrome, and with it Edge and Opera | 20                      | 89               |
| Chrome on Android                  | before 148              | 148              |
| Firefox on a computer              | 148                     | 151              |
| Safari                             | 6                       | no Web Serial    |

## Decision

`src/entry.ts` selects one of three cases before another module loads:

| Place of the page                                                                  | Content                                         |
| ---------------------------------------------------------------------------------- | ----------------------------------------------- |
| Not in a frame                                                                     | The complete page                               |
| In a frame with exactly one page around it, of the origin `https://www.xila.dev`   | The complete page without its header and footer |
| Each other frame, also with a sandbox that removes the origin, or without the list | Only the demonstration, as before               |

- The referrer, a parameter or a message never decides this.
- The origin is a constant. The tests answer in the place of `https://www.xila.dev`, so they test the published build, and no build accepts another origin.
- The check of the build for the demonstration stays (`configuration/frame_isolation.ts`). `src/entry.ts` imports no other code: a module that it shares with the demonstration makes this check fail.
- Three messages exist: the height, the theme, and the result of an installation or an update ([embedding.md](../embedding.md)). The fragment selects the view and the board.
- The website counts the results. The message has the action, the model of the board and the result, each from a fixed list. The board manager itself contacts no server for this, and sends nothing outside the frame of the website.
- The frame is as high as its content, so the middle of the frame is possibly not visible. Before a window opens, the button that the user selected moves to the lower edge of the view. Then an `IntersectionObserver` gives the part of the frame that the user sees, and the page places the window there. This needs no message.

### Conditions for the website

- **Only its own scripts.** Chromium gives the permission for a port to the origin of the top page, not to the origin of the frame ([source](https://github.com/chromium/chromium/blob/main/chrome/browser/serial/chrome_serial_delegate.cc)). In the frame, this is `https://www.xila.dev`. The website thus runs only scripts from its own files.
- **A frame that stays.** The website does not remove or load the frame again while the user works in it.
- The separate origin protects the code, the memory and the storage of the board manager. It does not limit the permission for the port.

## Impact on the design priorities

- RAM, flash memory and CPU time of the device: none.
- Security: the website becomes a part of what must be correct. See the limits.
- Maintainability: one more layout, one style file and three messages.

## Limits

- The page trusts the website that shows it, and its separate origin does not replace this trust. An installation needs the typed name of the board. An update of the firmware, and each change of the applications or the settings, needs a click and a confirmation in the frame.
- An open window is part of the frame. It moves when the user scrolls the website, only the frame becomes dark, and the Tab key can leave the frame.
- The permission for the port was read in the source of Chromium. No test with a real board in a frame exists.
- The browser tests use Chromium only.

## Alternatives that were rejected

- **A component of the website in place of the frame.** The page keeps its own origin and its own policy.
- **`document.referrer`.** The page around the frame selects what it holds.
- **A message for the visible part or for the board.** The browser gives the first, and the fragment gives the second.
- **An origin for the tests in the build.** The tests do not need it.
- **`port.forget()` after each operation.** The user would select the port again after each restart of a board.
