/** How a board reaches the computer: a USB bridge chip, or USB of the board itself. */
export type Connection = "bridge" | "native";

export interface Firmware {
  readonly version: string;
  /** The day of the build, as YYYY-MM-DD. */
  readonly date: string;
  readonly commit: string;
}

export interface BoardDescription {
  /** The identifier in the release files, such as `wt32-sc01-plus`. */
  readonly identifier: string;
  readonly name: string;
  readonly chip: string;
  readonly connection: Connection;
  readonly firmware: Firmware;
  readonly storage: {
    readonly size: number;
    readonly applications: number;
    /** Accounts, settings, user files and system files. */
    readonly other: number;
  };
}

export interface ApplicationIcon {
  readonly text: string;
  readonly color: string;
}

/** What the catalog and the board both know about an application. */
export interface Application {
  /** The package name, such as `dev.xila.clock`. */
  readonly name: string;
  readonly displayName: string;
  /** Missing when the page cannot read the record of the board. */
  readonly version?: string;
  /** The size of the archive in bytes. A real board does not give it. */
  readonly size?: number;
  readonly icon: ApplicationIcon;
}

export interface CatalogEntry extends Application {
  readonly version: string;
  readonly size: number;
  readonly summary: string;
  /** The name of the capture in `src/assets/screens/`. */
  readonly screen?: string;
}

/** The download of the page, then the steps of the browser module of `tools`. */
export const INSTALLATION_STEPS = [
  "download",
  "prepare",
  "send",
  "install",
  "finish",
] as const;

export interface Settings {
  /** A zone of the time zone database, such as `Europe/Paris`. */
  readonly timeZone: string;
  readonly timeServer: string;
  /**
   * The name of the network to write, or an empty text to keep the present
   * record. The page never reads this record, because it holds a password.
   */
  readonly network: string;
}

/** A setting that a board cannot use. */
export type SettingsFault = "time-server" | "network";

/** Receives the step that runs and its completed part, from 0 to 1. */
export type Progress = (
  step: (typeof INSTALLATION_STEPS)[number],
  completed: number,
) => void;

/** An operation failed. `kind` selects the text of the page. */
export class BoardError extends Error {
  readonly kind: string;
  /** What the board wrote, for the log of the operation. */
  readonly report: string;

  /** `message` is a text of the board or of a library. */
  constructor(kind: string, message = kind, report = "") {
    super(message);
    this.name = "BoardError";
    this.kind = kind;
    this.report = report;
  }
}

/**
 * The applications of one board. The views know only this interface, so they do
 * not know whether the board is simulated. The facts about the protocol and the
 * limits of a board come from the implementation, not from the views (decision
 * record 0006).
 */
export interface ApplicationManager {
  /** The account can change the board. */
  readonly canChange: boolean;
  /** The text below the steps of an operation. */
  readonly note: string;
  /** Missing when the firmware does not give it. */
  freeStorage(): Promise<number | undefined>;
  /** The installed applications, in the order of their displayed names. */
  applications(): Promise<readonly Application[]>;
  /** The latest version of each application that the page can install. */
  catalog(): Promise<readonly CatalogEntry[]>;
  /** The free bytes that an installation needs. Missing when only the board knows. */
  necessaryStorage(entry: CatalogEntry): number | undefined;
  /**
   * Installs an application, or replaces its installed version. A result is the
   * question of the board about its services, with the text of the board: call it
   * again after the user accepts them.
   */
  install(
    entry: CatalogEntry,
    progress: Progress,
    areServicesAccepted: boolean,
  ): Promise<string | undefined>;
  /** Removes an application. The data of its users stays on the board. */
  remove(name: string): Promise<void>;
  /** Ends an installation, an update or a removal that stopped. */
  recover(): Promise<void>;
}

/** One board. It does one operation at a time: a second one fails with `busy`. */
export interface Board extends ApplicationManager {
  restart(): Promise<void>;
  settings(): Promise<Settings>;
  /** Finds the first setting that the board cannot use. */
  checkSettings(settings: Settings): SettingsFault | undefined;
  /** Writes the settings, then restarts the board, which reads them at its start. */
  saveSettings(settings: Settings): Promise<void>;
}

/** The free bytes of the storage. */
export function freeStorage({ storage }: BoardDescription): number {
  return storage.size - storage.applications - storage.other;
}
