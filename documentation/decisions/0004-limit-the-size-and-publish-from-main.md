# 0004. Limit the size of the page and publish only from main

- Status: Accepted
- Date: 2026-12-28
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: The page gets another address, a file goes over its limit, or GitHub Pages can send headers for a repository

## Context

A person opens the page to do one operation, also on a slow connection. A dependency can make the page larger without a visible change. The page is the part to protect (record 0003), so the way to publish it is a part of the protection.

## Decision

`scripts/check_size.ts` counts each file of the build and compares each group with its limit. A file without a group fails the check.

| Group                           | Limit  | Size on 2026-12-30 |
| ------------------------------- | ------ | ------------------ |
| Page and styles, with gzip      | 180 KB | 172.1 KB           |
| Modules of nanoflash, with gzip | 520 KB | 506.8 KB           |
| Fonts                           | 41 KB  | 40.5 KB            |
| Captures of applications        | 45 KB  | 43.6 KB            |
| Files of the release            | 25 MB  | 24.1 MB            |

The first limit was 60 KB until [record 0013](0013-use-react-and-the-shared-components.md). A visitor does not download all of these files. The page loads nanoflash and the files of one board only after the user selects an installation.

`check.yml` runs for each pull request: format, types, workflows, unit tests, build, size and browser tests. `publish.yml` runs for each change of `main`. Until the page could install firmware, it started only by hand, so that no incomplete page was published. It runs the same checks first, then builds and publishes to GitHub Pages. A run on another branch publishes nothing. Only the job that deploys has a permission to write.

Each action is pinned by its commit. Dependabot proposes a new version of an action or a package after seven days.

## Impact on the design priorities

- Security: a tag of an action that moves does not change the workflow. A pull request cannot publish.
- Maintainability: the shared `setup-node` action of the workspace is not used, because it calls other actions by tag.

## Limits

- The settings of the repository are not in these files: the source of GitHub Pages must be "GitHub Actions", the environment `github-pages` must permit only `main`, and the address must be `board.xila.dev` before the first publication. Without it, the page shares the origin of `github.io` with other projects.
- A deployment replaces all files. A page that was open before it cannot load a file with an old name. A reload of the page corrects this.
