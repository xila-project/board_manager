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

/** A setting is missing when the board uses its default. */
export interface Settings {
  /**
   * A zone of the time zone database, such as `Europe/Paris`, or the rule of the
   * board when it has no name.
   */
  readonly timeZone?: string;
  readonly timeServers?: readonly string[];
  readonly hostName?: string;
}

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
 * One board. It does one operation at a time. The views know only this interface,
 * so they do not know whether the board is simulated. The facts about the
 * protocol and the limits of a board come from the implementation, not from the
 * views (decision record 0006).
 */
export interface Board {
  /** The account can change the board. */
  readonly canChange: boolean;
  /** The text below the steps of an operation. */
  readonly note: string;
  readonly installationNote: string;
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
  /** The zones that `changeSettings` accepts. */
  readonly timeZones: readonly string[];
  /** What occurs with the password of a network. */
  readonly passwordNote: string;
  settings(): Promise<Settings>;
  /**
   * Writes the settings that have a value. The board reads them, and the
   * network, only at its start.
   */
  changeSettings(changes: Settings): Promise<void>;
  /**
   * Replaces the Wi-Fi network. `null` is a network without a password. Nothing
   * reads the present one, because its record holds a password.
   */
  setNetwork(name: string, password: string | null): Promise<void>;
  /** The board has values that it uses only after its next restart. */
  readonly needsRestart: boolean;
  restart(): Promise<void>;
}

/** The free bytes of the storage. */
export function freeStorage({ storage }: BoardDescription): number {
  return storage.size - storage.applications - storage.other;
}
