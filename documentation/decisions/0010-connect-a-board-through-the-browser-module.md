# 0010. Connect a board through the browser module of tools

- Status: Accepted
- Date: 2026-12-28
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: the browser module gets a release, a session copies a file, or the board gives rights without a password

## Context

The page must show which board is connected and sign in to it. The protocol is in the library `xila-tools-console` of `xila-project/tools` (record 0006). Its browser module has an approved interface, but no release. The module does no input and no output: the page gives it the received bytes and the time, and sends its output.

A session can have the rights of an administrator. The board ends a signed-in session after 10 seconds without a request ([Core record 0469](https://github.com/xila-project/core/blob/main/documentation/decisions/0469-identify-a-board-and-sign-in-with-frames.md)).

## Decision

- `src/serial/connection.ts` has the only loop between the port and the module. `src/serial/board_session.ts` holds what the page knows about the board. `src/views/connection.tsx` shows it.
- `src/serial/console_module.ts` selects the module. Its value is missing today, so the published page has no link and no address for the connection. The build for the browser tests replaces this file with a test double. A build that would put the double in `dist` stops (`configuration/console_module.ts`).
- **Password.** It is only in the input element. The page gives it to the module and empties the input in the same call, before the board can answer to it. It is never in the state of a component, an address, a log or the storage of the browser. The page overwrites the sent bytes. It does not keep the password to sign in again.
- **Another board.** A USB bridge keeps its port when another board is connected to it. The page thus reads the identity of the board before each sign-in and before the first account. If the identity is not the one that the page shows, the page shows the new one, does not send the password and asks again.
- **End of a session.** The page shows the sign-in again when the board ended the session. When the page closes the port, it first waits at most one second for the output that is not sent, because an abort discards the Control+C that ends a request. It closes the port when the user leaves the view, so that the installation can use the port.
- **Old state.** When the page did not run for more than 10 seconds, it hides the state until the board gives an answer that is later than the end of this pause (`lastAnswer`). If the module closes the session because an answer from before the pause is missing, the page starts a new session on the same port. It tries this for 30 seconds: a second sleep of 30 seconds or more in this time ends the connection with `no-answer`.
- **Time before a request.** The page gives the module the time before each request. After a pause, the module then asks for the state first. If not, the request can go to the login prompt of the board. The module sends a password only when the state still permits it.
- **Name of the user.** The page shows the name that the user typed. For a session of another person, it shows the name that the board gives. The board gives `root` for each member of `sudo`: the page then shows an administrator without a name. After a change of the state without a request, only the name of the board counts.
- **First account.** The page shows the rules for the name and the password. The module checks the password with the code of the board before it sends anything. The board decides.
- **No worker.** The policy of the page refuses each worker (`require-trusted-types-for 'script'` and `trusted-types 'none'`, record 0003), and the policy stays. The page starts each timer after an answer of the board, not in another timer. In a hidden tab, Chromium limits only the timers that other timers start to one call each minute.
- The module gives the speed of the port and the two signals (`serialSettings`), so that `xila device` and the page use the same values.

## Measurement

Chromium in a hidden tab, 28 December 2026, 95 seconds, with a limit that starts after 10 seconds in place of 5 minutes (`IntensiveWakeUpThrottling:grace_period_seconds/10`). A local HTTP answer took the place of the port.

| Timer of 3 seconds            | Time between two calls |
| ----------------------------- | ---------------------- |
| Starts after an answer        | 3.2 to 7.5 seconds     |
| Starts in the timer before it | up to one minute       |

## Impact on the design priorities

- CPU time of the device: one small request each 3 seconds while the page is open.
- Security: the policy of the page does not change. The board checks each right, and the page only shows the state.
- Maintainability: the types of the interface are a copy until the module has a release.

## Alternatives

- A worker with a Trusted Types policy for one address: it needs an exception in the policy, and the measurement shows no need for it.
- A view that waits for the module: its tests then come late, and the interface is not used before its release.
- A button that is not active until the module exists: the page shows no dead button.

## Limits

- JavaScript cannot overwrite a string. The password stays in the memory of the browser until its garbage collection.
- A browser can offer to save the password, although the page asks it not to. The user decides this.
- Two boards of the same model with the same firmware have the same identity, because the interface has no serial number. The page cannot see a change between them.
- When the computer sleeps, the board ends the session. The user signs in again.
- The clock of the page can stop while the computer sleeps. The page then shows the old state for at most 3 seconds, until the next answer.
- No test with a real board or with the real module.
