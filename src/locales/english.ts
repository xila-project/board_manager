const LOST =
  "The connection to the board stopped. Connect the board again and try again.";
const PORT_NOT_OPEN =
  "The browser cannot open the port. Close each program and each other tab of this page that uses it, then try again. On Linux, your account needs the right to use serial ports.";
const NO_DOWNLOAD =
  "The page cannot download the files. Check the network, load this page again and try again.";

/** A text about a board, with a page of the website that continues it. */
export interface Note {
  readonly text: string;
  /** The note is only for an installation. */
  readonly installation?: boolean;
  /** The note is only for a board that has Xila. */
  readonly hasXila?: boolean;
  /** A path of the website, or an address of another website. */
  readonly link?: { readonly name: string; readonly path: string };
}

const DRIVERS = {
  name: "Find the driver",
  path: "https://docs.espressif.com/projects/esp-idf/en/stable/esp32/get-started/establish-serial-connection.html",
};

// The storage images of the pinned release decide these texts.
const NO_APPLICATION: Note = {
  text: "The installation includes no application.",
  installation: true,
};
const SHELL_ONLY: Note = {
  text: "This firmware has only a shell. It cannot run applications, and this page cannot connect to it.",
};

/** The browsers with Web Serial. */
const BROWSERS = "Chrome, Edge, Opera, Zen or a current Firefox";

/** The path of the installation guide on the website. */
export const GUIDE = "/how-to/install-on-a-board/";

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
    navigation: "Pages",
    menu: "Menu",
    close: "Close the menu",
    pages: {
      firmware: "Install or update",
      connection: "Your board",
      demonstration: "Demonstration",
    },
  },
  footer: {
    page: "Page",
    source: "Source code",
    problem: "Report a problem",
    website: "xila.dev",
  },
  unsupported: {
    message: `This browser cannot open a USB port. Open this page in ${BROWSERS} on a computer. On Linux, you can also build Xila and write it to the board from the command line.`,
    link: {
      name: "Command line",
      path: `${GUIDE}#before-you-build-the-firmware`,
    },
  },
  navigation: "Board",
  leaving: {
    question: "Disconnect the board?",
    content: "Input that you did not save is lost.",
    action: "Disconnect",
  },
  cancel: "Cancel",
  close: "Close",
  again: "Try again",
  reading: "Reading the board...",
  log: "Log",
  confirmation: (value: string) => `Type ${value} to continue`,
  views: { board: "Board", applications: "Applications", settings: "Settings" },
  frame: {
    complete: "Open the complete page",
    full: "Open in a full page",
    overview: "Overview",
  },
  demonstration: {
    name: "Demonstration",
    title: "Demonstration. No board is connected.",
    password: "The demonstration ignores the password. Do not type a real one.",
    leave: "Leave the demonstration",
    faster: "The demonstration is faster than a board.",
  },
  start: {
    title: "Manage your Xila board",
    introduction:
      "Install or update Xila on a board through a USB cable, or look at a simulated board first. You need no account.",
    install: "Install or update Xila",
    connect: "Connect a board",
    explore: "Explore the demonstration",
    screen: "Simulated screen",
    limits:
      "On a real board, this page installs and updates the firmware and the applications, and changes the settings.",
  },
  firmware: {
    title: "Install or update Xila",
    introduction: (day: string) =>
      `This page writes the development build of ${day} to your board. Use it to evaluate Xila, not in products in the field.`,
    hasXila: "If the board already has Xila",
    boards: "Select your board",
    onComputer: "Open this page on a computer to do this.",
    otherBrowser: `Open this page in ${BROWSERS} to do this.`,
    notes: {
      "wt32-sc01-plus": [
        {
          text: "The installation includes applications, but not Home Assistant or Dashboard.",
          installation: true,
        },
        {
          text: "If the board has Xila from before 20 December 2026, an installation can leave old password hashes and the Wi-Fi password in the flash memory. Before you give this board away, erase its complete flash memory.",
          installation: true,
          hasXila: true,
          link: {
            name: "Give a panel away",
            path: "/how-to/look-after-a-panel/#give-a-panel-away",
          },
        },
        {
          text: "To keep your files, copy the complete flash memory first. The copy is useful only with the Xila build that is on the board now. Keep it private: it holds password hashes and the Wi-Fi password. A restore of this copy is not tested on a board.",
          installation: true,
          hasXila: true,
          link: {
            name: "Back up",
            path: "/how-to/look-after-a-panel/#back-up",
          },
        },
      ],
      "wt32-sc01": [
        {
          text: "On Windows, this board can need the CP210x driver from Silicon Labs. Without it, the list of ports is empty.",
          link: DRIVERS,
        },
        {
          text: "The installation includes the applications Calculator and Digits. This firmware has no Wi-Fi, so it cannot use Home Assistant or Dashboard.",
          installation: true,
        },
      ],
      "nano-33-ble": [
        SHELL_ONLY,
        {
          text: "The board changes its port during an installation or an update. After about 15 seconds, the page can ask for the port a second time.",
        },
      ],
      "esp32-generic": [
        { text: "The chip must have revision 1.0 or later." },
        NO_APPLICATION,
      ],
      "esp32-s3-generic": [
        NO_APPLICATION,
        {
          text: "Modules with octal flash memory, for example the ESP32-S3-WROOM-2, do not work.",
        },
      ],
      "esp32-c3-generic": [
        SHELL_ONLY,
        {
          text: "The chip must have revision 0.3 or later. An older chip accepts the installation, but Xila does not start.",
        },
      ],
      "esp32-c6-generic": [NO_APPLICATION],
    } as Partial<Record<string, readonly Note[]>>,
    generic: [
      {
        text: "This image is for development boards with this chip and at least 4 MB of flash memory. It is not tested on a board yet. On a WT32 board, select that board.",
      },
      {
        text: "Use the UART port of the board, which has a USB-to-UART bridge. A board that has only the USB port of the chip does not work yet.",
      },
      {
        text: "On Windows, the bridge can need a driver, for example CP210x from Silicon Labs or CH340 from WCH. Without it, the list of ports is empty.",
        link: DRIVERS,
      },
    ] as readonly Note[],
    untested: {
      text: "Nobody has tested this build on this board yet.",
    } as Note,
    memoryCard: (day: string): Note => ({
      text: `An installation does not change a microSD card. But the new Xila cannot read a card that a build from before ${day} wrote, so do not use a card to move files from such a build.`,
      installation: true,
      hasXila: true,
    }),
    chip: "Chip",
    release: "Release",
    commit: "Commit",
    download: "Download",
    erased: "Erased",
    erasedValue: "accounts, applications, files, settings",
    stays: "Stays",
    staysValue: "none of your data",
    staysWithCard: "the microSD card",
    replaced: "Replaced",
    replacedValue: "the firmware",
    duration: "Duration",
    durationValue: "some minutes",
    select:
      "Select your board to see what an update and an installation change.",
    steps: {
      storage:
        "Ask the board for its storage format. An older Xila does not answer, so this can take 40 seconds",
      download: "Read the files",
      verification: "Compare the content of the board",
      restart: "Restart the board",
    },
    install: {
      name: "Install",
      purpose: "For a new board, or to erase a board and start again.",
      action: "Erase and install",
      question: (name: string) => `Erase the ${name} and install Xila?`,
      working: (name: string) => `Install Xila on the ${name}`,
      warning:
        "You cannot undo this. The page checks the chip of the board, not its model, so disconnect other boards.",
      connection: "Connect to the board",
      writing: "Erase the board and write the files",
      done: (name: string) => `Xila is installed on the ${name}.`,
      next: "Create the first account on the screen of the board, or on its serial console.",
      nextWithoutScreen:
        "Create the first account on the serial console of the board.",
      start: {
        text: "The website shows the first steps after an installation.",
        link: { name: "Start Xila", path: "/board-flasher/#start-xila" },
      } as Note,
      written:
        "The board possibly does not start before an installation is complete.",
    },
    update: {
      name: "Update",
      purpose:
        "For a board that has Xila. If this page can update your board, your data stays on it. The applications keep their version, so an application possibly does not work after the update.",
      staysValue: "accounts, applications, files, settings",
      /** For a board with `storageMoved`. */
      moved: {
        purpose: (day: string) =>
          `For a board that has the Xila of ${day} or later. Your data stays on the board.`,
        reason:
          "The storage of an older Xila is at another place, so the update would delete the accounts and the files of the board. This board has no partition table, so the page cannot find a wrong answer.",
        next: "Sign in with your account. If Xila asks for a first account, the board had an older build, and its accounts and files are deleted.",
        written: (day: string) =>
          `The board possibly does not start before an update is complete. The files stay only if the board had the build of ${day} or later.`,
      },
      action: "Update the firmware",
      question: (name: string) => `Update the ${name}?`,
      working: (name: string) => `Update the ${name}`,
      warning:
        "The page first compares the partition table of the board, which is the map of its flash memory. If it is different, the page stops and changes nothing.",
      refusal: (day: string) =>
        `If the Xila on your board was built before ${day}, or if you do not know its build date, do not update.`,
      reason:
        "After the update, Xila would not start. Your files would stay on the board, but the new Xila cannot read them.",
      older: (day: string) =>
        `If your Xila is newer than the build of ${day}, the update replaces it with this older build.`,
      date: "To see the build date, open Settings, then About, on the screen of the board.",
      dateWithoutScreen: (release: string) =>
        `This board has no screen that shows the build date. It is in the name of the release that you installed, for example ${release}.`,
      otherWays:
        "You can keep the Xila on your board, or erase the board and install the new Xila. If an earlier update stopped, use the date that the board had before it.",
      condition: (day: string) =>
        `The build date of my board is ${day} or later.`,
      connection: "Connect to the board and compare its partition table",
      writing: "Write the firmware",
      verification: "Compare the firmware",
      done: (name: string) => `The firmware of the ${name} is updated.`,
      next: "Sign in with your account. The page did not change the accounts, the applications, the files and the settings.",
      notStarted: {
        text: "If Xila does not start, its files are possibly from an earlier build. Do not use Erase and install: it erases these files. The recovery steps in the installation guide write the earlier firmware as an update, which keeps them.",
        link: {
          name: "Recovery steps",
          path: `${GUIDE}#xila-does-not-start-after-an-update`,
        },
      } as Note,
      written:
        "The board possibly does not start before an update is complete. Your files are not changed.",
      refusals: {
        "wrong-partition-table": {
          cause:
            "This board has another partition table than the new Xila needs, so the page stopped.",
          wayOut:
            "Check that you selected the correct board. Another table is usual for a board without Xila, or with an older Xila.",
        },
        "other-storage-format": {
          cause:
            "The Xila on this page has another storage format than the Xila on your board, so it cannot read the storage. The page stopped.",
          wayOut: "You can keep the Xila on your board.",
        },
        "other-flash-layout": {
          cause:
            "The Xila on this page has its storage at another place than the Xila on your board. An update would delete the accounts and the files, so the page stopped.",
          wayOut: "You can keep the Xila on your board.",
        },
      } as Partial<Record<string, { cause: string; wayOut: string }>>,
      erase:
        "To use the Xila on this page, erase the board and install it. This erases your data.",
      unknownStorage:
        "The board did not say which storage format it has. Nothing is changed yet.",
      copy: {
        "wt32-sc01-plus":
          'To keep your files, close this window and read the text under "Update" first.',
      } as Partial<Record<string, string>>,
      /** What an update cannot do on a board. */
      notes: {
        "wt32-sc01-plus": [
          {
            text: "This page can update only a board with Xila from 30 December 2026 or later. For an older build, an installation erases your data. With the release of 28 December 2026, the command line can keep your files. Files of an earlier release cannot be kept.",
            link: {
              name: "Migration from layout revision 2",
              path: "https://github.com/xila-project/platforms/blob/main/examples/boards/README.md#build-and-flash-the-wt32-sc01-plus-firmware:~:text=Migration%20from%20layout%20revision%202",
            },
          },
        ],
      } as Partial<Record<string, readonly Note[]>>,
    },
    port: "After you continue, the browser asks which port this page can use.",
    allPorts: {
      reason:
        "The list had only the usual ports for this board. If your board was not in it, use Show all ports.",
      action: "Show all ports",
      note: "The browser now shows all ports. Select the port of your board.",
    },
    portName: {
      "wt32-sc01-plus":
        'The name of this board in the list is usually "USB JTAG/serial debug unit", or "USB Serial Device" on Windows.',
      "wt32-sc01":
        'The name of this board in the list usually contains "CP210".',
    } as Partial<Record<string, string>>,
    note: "Do not disconnect the cable, and keep this page open.",
    bootloader: {
      message:
        "The board is now in its boot loader, and has another port. Select this port in the window of the browser. Nothing is changed yet: to cancel, press the reset button of the board one time.",
      action: "Select the port",
    },
    guide: "Installation guide and recovery",
    reset: "The board did not restart. Press its reset button.",
    notCompared:
      "The page did not compare the content of the board with the files, because the board does not permit it.",
    limits: "To add, update or remove applications, connect the board.",
    unwritten: "Nothing is changed on the board.",
    errors: {
      "no-port-chosen": "No port is selected.",
      "port-request-refused": "The browser did not show the list of ports.",
      io: "The browser cannot use the port. Close each program that uses it, connect the board again and try again.",
      "port-not-open": PORT_NOT_OPEN,
      disconnected: LOST,
      "not-granted": LOST,
      "wrong-chip":
        "The board on this port has another chip. Select the correct board or the correct port.",
      "no-sync":
        "The board does not answer. Use a USB cable that carries data. If the board has the buttons BOOT and RESET (or EN), hold BOOT, press and release RESET, then release BOOT. Try again.",
      "no-response":
        "The board does not answer. Use a USB cable that carries data, connect the board again and try again.",
      "not-in-download-mode":
        "The boot loader of the board did not start. Connect the board again and try again.",
      "no-bootloader":
        "The boot loader of the board does not answer. Press the reset button of the board two times quickly, then try again.",
      "flash-too-small": "The flash memory of the board is too small for Xila.",
      "checksum-mismatch":
        "A downloaded file is not correct. Load this page again and try again.",
      "image-source": NO_DOWNLOAD,
      "layout-file": NO_DOWNLOAD,
      "partition-table-unreadable":
        "The page cannot read the partition table of the board, so it cannot know if an update is safe.",
      "verification-failed":
        "The content of the board is not correct. Try again.",
      unknown: "The operation stopped. Load this page again and try again.",
    } as Partial<Record<string, string>> & { readonly unknown: string },
  },
  connection: {
    title: "Your board",
    introduction:
      "Use a USB cable to connect a board that has Xila. This page signs you in, then shows the applications and the settings of the board.",
    connect: "Connect",
    again: "Connect again",
    port: "The browser asks which port this page can use.",
    waiting:
      "The page waits for the board. This can take 30 seconds. A build from before 30 December 2026 does not answer.",
    restarting:
      "The board restarts, and the page connects to it again. This can take one minute.",
    restarted: "The board started again. Sign in to continue.",
    disconnected: "The board is disconnected.",
    leave: "Disconnect",
    signOut: "Sign out and disconnect",
    unknownBoard: "Xila board",
    firmware: "Firmware",
    built: "Built on",
    commit: "Commit",
    storage: "Free storage",
    storageValue: (free: string, size: string) => `${free} of ${size}`,
    asleep: "The page did not run for some time. It reads the board again.",
    signIn: {
      title: "Sign in",
      introduction: "Use an account of this board.",
      ended:
        "The board ended the session. This occurs when the board restarts, when the computer sleeps, or when the browser slows this page in a hidden tab. Sign in again.",
      userName: "User name",
      password: "Password",
      action: "Sign in",
      working: "The board checks the password.",
    },
    account: {
      title: "Create the first account",
      introduction:
        "This board has no account. The first account is an administrator. Keep its password: this page cannot replace a lost password.",
      userNameRule:
        "1 to 32 characters. The first one is a letter from A to Z or from a to z. Each other one is such a letter, a digit, _ or -.",
      passwordRule:
        "Do not use the Tab key or start with ~XC. The user name and the password together can have about 175 characters. Letters with accents count as two or more.",
      refused:
        "The user name or the password is not valid. Use another one. The reason is:",
      repeat: "Password again",
      different: "The two passwords are different.",
      action: "Create the account",
      working: "The board creates the account.",
    },
    enable: {
      title: "Allow management",
      introduction:
        "This board does not permit its management through the cable. After you allow it, an administrator who signs in through the cable can read and change the files of the board. The board keeps this setting after a restart, and this page cannot change it back.",
      administrator: "Only an administrator can do this.",
      action: "Allow management",
      working: "The board writes the setting.",
    },
    signedIn: {
      title: (name: string) => `Signed in as ${name}`,
      unknownUser: "This board is already signed in",
      administrator: "Signed in as an administrator",
      privileged: "This account is an administrator.",
      unprivileged: "This account cannot change the board.",
    },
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
    summary: (count: number, free: string | undefined) =>
      `${count === 0 ? "No application" : count} installed${free ? `, ${free} of storage free` : ""}.`,
    unprivileged:
      "This account cannot change the applications. Sign in as an administrator.",
    unknownVersion: "Unknown version",
    available: (version: string) => `${version} available`,
    change: (from: string, to: string) => `${from} to ${to}`,
    needs: (size: string) => `needs ${size} of free storage`,
    add: "Add an application",
    search: "Search",
    noOther: "The registry has no other application.",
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
    consent: (name: string) =>
      `${name} starts by itself each time the board starts, also when nobody is signed in. The board describes below what it can do. If you accept, newer versions from the same publisher do not ask again. You do not need the option --allow-services: the button does this.`,
    accept: "Accept and install",
    steps: {
      download: "Download the signed files",
      prepare: "Set the clock of the board",
      send: "Send the files to the board",
      install: "Check the signatures and install the application",
      finish: "Compare the installed version",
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
    content: (name: string, size: string | undefined) =>
      `This erases the application${size ? ` and makes ${size} of storage free` : ""}. The data that you saved with ${name} stays on the board.`,
    alternative: "Remove it, then install it again. Your data stays.",
    done: (name: string) => `${name} is removed.`,
    steps: { removal: "Remove the application" },
  },
  recovery: {
    title: "Interrupted change",
    purpose:
      "If an installation, an update or a removal was interrupted, use Recover. It finishes the change or cancels it.",
    action: "Recover",
    question: "End the interrupted change?",
    content:
      "The board completes the change, or goes back to the state before it. Without an interrupted change, nothing is different after this. The data of the users stays on the board.",
    alternative: {
      message: "Recover ends the interrupted change.",
      action: "Recover",
    },
    done: "Done. The board has no interrupted change.",
    steps: { recovery: "End the interrupted change" },
  },
  operations: {
    note: "Do not disconnect the cable, and keep this page open.",
    installationNote:
      "Do not disconnect the cable, and keep this page open. This can take some minutes, and the board does not show how much is complete.",
    incomplete: "A part of this text is missing.",
    firmware: {
      message:
        "A later firmware possibly has this function. Your data stays on the board during an update.",
      action: "Update the firmware",
    },
  },
  restart: {
    title: "Restart",
    purpose:
      "The board reads its settings and its network only when it starts. Restart it after the last change.",
    action: "Restart the board",
    question: "Restart the board?",
    content:
      "The programs that run on the board stop. All files stay on the board.",
    done: "The board restarts.",
    steps: { restart: "Restart the board" },
  },
  settings: {
    title: "Save on the board",
    introduction: "Changes take effect after you restart the board.",
    general: "Time and name",
    timeZone: "Time zone",
    timeServers: "Time servers",
    timeServersRule:
      "1 to 3 names or addresses, with a space between them. The board gets the time from them through the network.",
    hostName: "Name of the board",
    hostNameRule: "Other devices on your network see this name.",
    unset: "Not set",
    action: "Save the settings",
    same: "You did not change a setting.",
    unprivileged:
      "This account cannot change the settings. Sign in as an administrator.",
    wireless: "Wi-Fi",
    networkNote:
      "This replaces the network of the board. The page cannot read the present network, and it cannot see if a password is correct.",
    network: "Name of the network",
    password: "Password of the network",
    passwordNote: "The board keeps the password in one of its files.",
    open: "This network has no password",
    networkAction: "Save the network",
    question: "Save these settings?",
    networkQuestion: "Replace the network of the board?",
    openQuestion: "Replace the network of the board with an open one?",
    withPassword: "The password that you typed",
    noPassword: "None. Each person can use this network.",
    later: "The board uses this after a restart.",
    save: "Save",
    steps: { write: "Write the values" },
    done: "Saved. Restart the board to use the new values.",
  },
  invalidValue: "The board cannot use this value. The rule is:",
  /** The errors of a connected board, by the code of the browser module. */
  errors: {
    busy: "The board does another operation. Wait until it is complete.",
    "storage-full":
      "The board does not have sufficient free storage. Remove an application, then try again.",
    "unknown-application": "This application is not on the board any more.",
    unknown: "The operation stopped. Load this page again and try again.",
    "port-not-open": PORT_NOT_OPEN,
    disconnected:
      "The connection to the board stopped. Connect the cable, then connect again.",
    "credentials-too-long":
      "The user name and the password are too long for the cable. Use the screen or the serial console of the board.",
    "invalid-argument": "The board cannot do this request. The reason is:",
    "board-changed":
      "Another board, or another firmware, is on this port now. The page did not send the password. Check the name and the firmware of the board, then try again.",
    "authentication-failed":
      "The board refused the sign-in. Check the user name and the password. After some attempts, the board refuses each one for some time: wait, then try again.",
    "permission-denied":
      "This account cannot do this. Sign in as an administrator.",
    unsupported:
      "The firmware of the board does not have this function. Update the firmware.",
    failed: "The board refused this. It gives this reason:",
    "no-answer":
      "The board does not answer. Check the cable and the port. A board does not answer if it has no Xila, a build from before 30 December 2026, or a firmware with only a shell. Select Install or update Xila to see what is possible for your board.",
    "board-older":
      "The firmware of the board is too old for this page. Select Install or update Xila to see what is possible for your board.",
    "module-older":
      "The firmware of the board is newer than this page. Load this page again.",
    "not-available":
      "A person is signed in on the console of the board, but the session does not start. The last line of the console is:",
    protocol:
      "The board sent an answer that this page cannot read. Connect again. If this occurs again, report the problem.",
    "not-permitted":
      "The board ended the session, or this account cannot do this. Sign in again as an administrator.",
    "not-found":
      "The firmware of the board does not have a necessary part. Update the firmware.",
    registry:
      "The page cannot read the package registry. Check the network, then try again.",
    "unknown-services":
      "The board needs a consent, but the page did not get its complete message. Try again.",
    expired:
      "The board refused the application list because it is out of date. Try again. If this occurs again, report the problem.",
    "no-entry":
      "The download does not agree with the application list. Try again.",
    "not-trusted":
      "The board refused the application: a signature or a digest is not correct, or the registry withdrew this version. Do not use it.",
    incompatible:
      "This application does not work with the board or with its firmware. A later firmware possibly accepts it.",
    "unknown-origin":
      "The board has this application, but the record of its version is not readable. An update is not possible.",
    "local-origin":
      "The application on the board comes from a file and not from the registry. An update is not possible.",
    "other-repository":
      "The application on the board comes from another registry. This page cannot update it.",
    incomplete:
      "The application is installed, but the last step failed. Use Recover to finish.",
    "package-busy":
      "The board does another operation on its applications. Wait, then try again.",
    "no-result":
      "The connection stopped during a change, so its result is not known. Connect again and look at the list of applications. If the change is not complete, use Recover below this list.",
    "setting-unknown":
      "The connection stopped, so it is not known if the board has the new values. Connect again, then save them again.",
    "not-returned":
      "The board did not come back after the restart. Disconnect its cable, connect it again, then select Connect again.",
    "several-boards":
      "More than one board of this model is connected. Select Connect again, then select the board that restarted.",
    "not-restarted":
      "The board did not restart. Try again, or disconnect its power and connect it again.",
    "other-archive":
      "The board has another version of the application than the one that the page sent. Another session possibly changed it. Try again.",
    "not-prepared":
      "The board could not prepare the installation. Open the log for the reason.",
    "not-stored":
      "The board did not store a file. Its storage is possibly full. Remove an application, then try again.",
    "invalid-time":
      "The clock of this computer is not correct. Set it, then try again.",
    "several-entries": "The files of the package registry are not correct.",
    "unexpected-file":
      "An unexpected file on the board stops the installation. Open the log and report the problem.",
  } as Partial<Record<string, string>> & { readonly unknown: string },
};
