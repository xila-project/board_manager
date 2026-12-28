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
  cancel: "Cancel",
  close: "Close",
  again: "Try again",
  confirmation: (value: string) => `Type ${value} to continue`,
  views: { board: "Board", applications: "Applications", settings: "Settings" },
  frame: { complete: "Open the complete page" },
  demonstration: {
    name: "Demonstration",
    title: "Demonstration. No board is connected.",
    limits:
      "This page does not manage applications or settings on a real board yet.",
    leave: "Leave the demonstration",
    faster: "The demonstration is faster than a board.",
  },
  start: {
    title: "Manage your Xila board",
    demonstration:
      "Look at a simulated board, and change its applications and settings. You need no hardware.",
    explore: "Explore the demonstration",
    screen: "Simulated screen",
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
    updates: (count: number) => {
      if (count === 0) return "All applications are up to date";
      return count === 1
        ? "1 application update"
        : `${count} application updates`;
    },
    manage: "Manage applications",
  },
  connections: { bridge: "USB bridge", native: "USB of the board" },
  applications: {
    summary: (count: number, free: string) =>
      `${count === 0 ? "No application" : count} installed, ${free} of storage free.`,
    available: (version: string) => `${version} available`,
    change: (from: string, to: string) => `${from} to ${to}`,
    needs: (size: string) => `needs ${size} of free storage`,
    add: "Add an application",
    search: "Search",
    results: (count: number) => {
      if (count === 0) return "No other application has these words.";
      return count === 1 ? "1 application" : `${count} applications`;
    },
    version: "Version",
    package: "Package",
    size: "Size",
    necessary: "Free storage necessary",
    capture: (name: string) => `${name} on a screen of 480 x 320 pixels`,
  },
  installation: {
    action: "Install",
    name: (name: string) => `Install ${name}`,
    question: (name: string) => `Install ${name}?`,
    done: (name: string, version: string) => `${name} ${version} is installed.`,
    steps: {
      download: "Download the signed files",
      clock: "Set the clock of the board",
      transfer: "Send the files to the board",
      verification: "Check the signatures on the board",
      installation: "Install the application",
    },
  },
  update: {
    action: "Update",
    name: (name: string) => `Update ${name}`,
    question: (name: string) => `Update ${name}?`,
    stays:
      "The data that you saved with the application stays on the board. The installed version stays until the new version is complete.",
  },
  removal: {
    action: "Remove",
    name: (name: string) => `Remove ${name}`,
    question: (name: string) => `Remove ${name}?`,
    content: (name: string, size: string) =>
      `This erases the application and makes ${size} of storage free. The data that you saved with ${name} stays on the board.`,
    done: (name: string) => `${name} is removed.`,
    steps: {
      removal: "Remove the files",
      records: "Read the list of applications",
    },
  },
  restart: {
    action: "Restart the board",
    question: (name: string) => `Restart ${name}?`,
    content:
      "The programs that run on the board stop. All files stay on the board.",
    done: "The board started again.",
    steps: { end: "Stop the programs", start: "Start the board" },
  },
  settings: {
    time: "Time",
    timeZone: "Time zone",
    timeServer: "Time server",
    wireless: "Wi-Fi",
    network: "Name of the network",
    noPassword: "The demonstration does not ask for the password of a network.",
    changes: (count: number) =>
      `${count} ${count === 1 ? "change" : "changes"}. The board restarts one time.`,
    question: "Save the settings and restart?",
    action: "Save and restart",
    write: "Write the settings",
    done: "The board started again with the new settings.",
    faults: {
      "time-server": "Type the name of a server, such as pool.ntp.org.",
      network: "The name of a network has at most 32 bytes.",
    },
  },
  errors: {
    busy: "The board does another operation. Wait until it is complete.",
    "storage-full":
      "The board does not have sufficient free storage. Remove an application, then try again.",
    "unknown-application": "This application is not on the board any more.",
    unknown: "The operation stopped. Close this window, then try again.",
  },
};
