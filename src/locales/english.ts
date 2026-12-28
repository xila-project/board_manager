/**
 * Each text of the page. Another language is another object of the same type.
 * A text states what the page does today.
 */
export const english = {
  product: "Xila board manager",
  name: "Board manager",
  title: (view: string) => `${view} - Xila board manager`,
  header: {
    home: "Xila board manager, start",
    theme: { light: "Use the light theme", dark: "Use the dark theme" },
  },
  footer: {
    build: "Build",
    source: "Source code",
    problem: "Report a problem",
    website: "xila.dev",
  },
  frame: {
    demonstration: "Demonstration. No board is connected.",
    complete: "Open the complete page",
  },
  start: {
    title: "Manage your Xila board",
    development:
      "This page is in development and does not manage a board yet. To install Xila on a board, use the board flasher of the website.",
    flasher: "Open the board flasher",
  },
};
