/** How a board reaches the computer: a USB bridge chip, or USB of the board itself. */
export type Connection = "bridge" | "native";

export interface Firmware {
  readonly version: string;
  /** The day of the build, as YYYY-MM-DD. */
  readonly date: string;
  readonly commit: string;
}

export interface BoardDescription {
  /** The identifier in the release files, such as `wt32-sc01`. */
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
  readonly version: string;
  /** The size of the archive in bytes. */
  readonly size: number;
  readonly icon: ApplicationIcon;
}

export interface CatalogEntry extends Application {
  readonly summary: string;
  /** The name of the capture in `src/assets/screens/`. */
  readonly screen: string;
}

export const INSTALLATION_STEPS = [
  "download",
  "clock",
  "transfer",
  "verification",
  "installation",
] as const;
export const REMOVAL_STEPS = ["removal", "records"] as const;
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

export const RESTART_STEPS = ["end", "start"] as const;

export const SETTINGS_STEPS = ["write", ...RESTART_STEPS] as const;

/** What an installation needs. */
export interface Estimate {
  /** The necessary free bytes of the storage. */
  readonly storage: number;
  /** The seconds to send the files, or undefined without a known value. */
  readonly seconds: number | undefined;
}

/** A setting that a board cannot use. */
export type SettingsFault = "time-server" | "network";

/** Receives the step that runs and its completed part, from 0 to 1. */
export type Progress<Step extends string> = (
  step: Step,
  completed: number,
) => void;

export type BoardErrorKind = "busy" | "storage-full" | "unknown-application";

export class BoardError extends Error {
  readonly kind: BoardErrorKind;

  constructor(kind: BoardErrorKind) {
    super(kind);
    this.name = "BoardError";
    this.kind = kind;
  }
}

/**
 * One board. The views know only this interface, so they do not know whether
 * the board is simulated. A board does one operation at a time: a second one
 * fails with `busy`. The facts about the protocol and the limits of a board come
 * from the implementation, not from the views (decision record 0006).
 */
export interface Board {
  describe(): Promise<BoardDescription>;
  /** The installed applications, in the order of their displayed names. */
  applications(): Promise<readonly Application[]>;
  estimate(application: Application): Estimate;
  /** Installs an application, or replaces its installed version. */
  install(
    entry: CatalogEntry,
    progress: Progress<(typeof INSTALLATION_STEPS)[number]>,
  ): Promise<void>;
  /** Removes an application. The data of its users stays on the board. */
  remove(
    name: string,
    progress: Progress<(typeof REMOVAL_STEPS)[number]>,
  ): Promise<void>;
  restart(progress: Progress<(typeof RESTART_STEPS)[number]>): Promise<void>;
  settings(): Promise<Settings>;
  /** Finds the first setting that the board cannot use. */
  checkSettings(settings: Settings): SettingsFault | undefined;
  /** Writes the settings, then restarts the board, which reads them at its start. */
  saveSettings(
    settings: Settings,
    progress: Progress<(typeof SETTINGS_STEPS)[number]>,
  ): Promise<void>;
}

/** The free bytes of the storage. */
export function freeStorage({ storage }: BoardDescription): number {
  return storage.size - storage.applications - storage.other;
}
