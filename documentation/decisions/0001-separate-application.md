# 0001. Manage boards in a separate application

- Status: Accepted
- Date: 2026-12-28
- Source: Recorded (https://github.com/xila-project/board_manager/issues/1)
- Review trigger: The website removes its board flasher, or a board gets a management page of its own

## Context

The board flasher of the website installs and updates the firmware. It shares its site with the documentation, the search and the package catalog. It cannot show or change what is on a board.

A tool that manages a board opens a session with the rights of root (Core decision on the device transfer, xila-project/core#1248). Each script of the same site can then reach this session.

## Decision

The board manager is an application in its own repository, with its own address (`board.xila.dev`). It manages one board through a USB cable: firmware, applications and settings. It is a static page without a server.

The page has two kinds of boards behind one interface: a simulated board for the demonstration, and a board on a serial port. The website can show the demonstration in a frame.

The website keeps its flasher until one release of the board manager had no serious fault.

## Impact on the design priorities

- RAM, flash memory and CPU time of the device: none.
- Security: the page has its own origin, thus its own serial permissions and its own store. A fault in a script of the documentation does not reach a board session.
- Maintainability: one more repository with its own build. During the move, the website and this repository both hold a list of boards and a pinned release.

## Alternatives that were rejected

- **Extend the flasher of the website.** The policy of the page must then permit the scripts of the documentation.
- **A desktop program.** It needs an installation and a build for each system. The command `xila` covers this use.
- **A page that the board serves.** It needs a network on the board, flash memory and an HTTP server.
