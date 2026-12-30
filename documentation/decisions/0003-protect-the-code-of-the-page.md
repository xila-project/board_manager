# 0003. Protect the code of the page first

- Status: Accepted
- Date: 2026-12-28
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: The page gets a session with a board, a service worker, a request to the registry, or a host that can send HTTP headers

## Context

The page can write any firmware to a connected board without a password. With a session, it will also have the rights of root on the board. If an attacker controls the code of the page, the signatures of the packages do not help: this code can skip them.

GitHub Pages publishes the page. It cannot send HTTP headers that a repository selects. Another site can put the page in a frame, and can give this frame the permission to use serial ports.

## Decision

| Threat                                | Protection                                                                                                                                                                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A foreign script in the page          | The policy below. No script, font, image or analytics from another site                                                                                                                                                          |
| A malicious dependency                | Only React, `xila-web-interface` with its dependencies, and nanoflash at run time ([record 0013](0013-use-react-and-the-shared-components.md)). Exact versions, a lockfile, no installation scripts, and a review of each update |
| A malicious publication               | A workflow publishes only from `main`, with actions pinned by commit. The page shows the commit of its build                                                                                                                     |
| Text from a hostile board or registry | Text nodes only. Trusted Types refuse markup, and the policy permits no Trusted Types policy                                                                                                                                     |
| Another site puts the page in a frame | In a frame, only the demonstration loads. [Record 0012](0012-show-the-complete-page-in-the-website.md) adds one exception, for the website                                                                                       |
| A link that starts an action          | A link can select a view. It never connects, installs or erases                                                                                                                                                                  |

The build writes this policy into a `<meta>` element (`configuration/content_security_policy.ts`):

```
default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self';
img-src 'self'; font-src 'self';
connect-src 'self' https://registry.xila.dev/ https://xila-project.github.io/applications/packages/;
base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'
```

The two addresses in `connect-src` are the package registry and its archives ([record 0011](0011-manage-a-board-with-the-module-and-the-registry.md)). `'wasm-unsafe-eval'` permits the WebAssembly of nanoflash and of the browser module of `tools`. It does not permit `eval` for JavaScript.

`src/main.ts` looks for a frame before it loads another module. In a frame of another site, it loads `src/framed.tsx`. The build fails when a module of `src/serial/` or nanoflash is reachable from this file (`configuration/frame_isolation.ts`). A test opens the page in a frame of another site that permits serial ports, with a sandbox and without one.

## Impact on the design priorities

- RAM, flash memory and CPU time of the device: none.
- Security: the main purpose of this record.
- Maintainability: a function that needs another address changes the policy and its test.

## Limits

- A `<meta>` policy cannot hold `frame-ancestors`, `sandbox` or a report address ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors)). Another site can thus still show the demonstration in a frame.
- The development server has no policy, because Vite adds inline styles there. The browser tests use the built page.
- A person who controls this repository or the GitHub account controls the page.

## Alternatives that were rejected

- **A test in the views, without two entry files.** The serial code then loads in the frame, and one mistake in a condition makes it reachable.
- **A page that refuses each frame.** The website shows the page in a frame.
- **`img-src data:`.** No image of the page needs it.
