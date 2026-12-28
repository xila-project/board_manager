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
    page: "Page",
    source: "Source code",
    problem: "Report a problem",
    website: "xila.dev",
  },
  navigation: "Board",
  views: { board: "Board" },
  frame: { complete: "Open the complete page" },
  demonstration: {
    name: "Demonstration",
    title: "Demonstration. No board is connected.",
    limits: "This page does not manage applications on a real board yet.",
    leave: "Leave the demonstration",
  },
  start: {
    title: "Manage your Xila board",
    demonstration:
      "Look at a simulated board with its applications and its storage. You need no hardware.",
    explore: "Explore the demonstration",
    development:
      "This page is in development and does not manage a real board yet. The board flasher of the website installs Xila on a board.",
    flasher: "Open the board flasher",
  },
  board: {
    screen: (names: string) => `Screen of the simulated board: ${names}`,
    firmware: "Firmware",
    built: "Built on",
    commit: "Commit",
    chip: "Chip",
    connection: "Connection",
    storage: (free: string) => `${free} of storage free`,
    applications: "Applications",
    otherFiles: "Other files",
    free: "Free",
  },
  connections: { bridge: "USB bridge", native: "USB of the board" },
};
