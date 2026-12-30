import type {
  ExpectedPartitionTable,
  FlashReport,
  Prepared,
  ProgressEvent,
  SerialPortLike,
} from "nanoflash";

export const INSTALLATION_STEPS = [
  /** Only with a `StorageCheck`. */
  "storage",
  "download",
  "connection",
  "writing",
  "verification",
  "restart",
] as const;
export type InstallationStep = (typeof INSTALLATION_STEPS)[number];

/** The functions of nanoflash that the page uses. */
export type Library = Pick<
  typeof import("nanoflash"),
  "prepare" | "requestPort"
>;

interface Ready {
  readonly library: Library;
  readonly manifest: Prepared;
}

/** An installation stopped. */
export class InstallationError extends Error {
  /** The kind of the error of nanoflash, `port-not-open`, or `unknown`. */
  readonly kind: string;
  /** Whether the flash memory possibly changed. */
  readonly written: boolean;

  constructor(cause: unknown, written: boolean) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = "InstallationError";
    this.kind = kindOf(cause);
    this.written = written;
  }
}

/** What nanoflash was doing when the connection stopped. */
function placeOf(error: unknown): unknown {
  return error instanceof Error && "during" in error ? error.during : undefined;
}

function kindOf(error: unknown): string {
  // nanoflash has the same kind for a port that does not open and a lost board.
  if (placeOf(error) === "opening the port") return "port-not-open";
  return error instanceof Error && "kind" in error
    ? String(error.kind)
    : "unknown";
}

/** Whether nanoflash sent a command that changes the flash memory, if it knows. */
function changeOf(error: unknown): boolean | undefined {
  const changed =
    error instanceof Error && "flashChanged" in error
      ? error.flashChanged
      : undefined;
  return typeof changed === "boolean" ? changed : undefined;
}

export type InstallationResult =
  | {
      readonly name: "done";
      readonly restarted: boolean;
      /** Whether nanoflash compared the content of the board with the files. */
      readonly compared: boolean;
    }
  /**
   * The board is in its boot loader and has another USB identity. The browser
   * needs an action of the user before the page can open this port. Call
   * `install` again in this action.
   */
  | { readonly name: "bootloader" }
  /**
   * The board does not give its storage format, and nothing is changed. Call
   * `install` again to write to the same port without this check.
   */
  | { readonly name: "unknown-storage" };

const STEP_OF_STAGE: Record<ProgressEvent["stage"], InstallationStep> = {
  connecting: "connection",
  erasing: "writing",
  writing: "writing",
  verifying: "verification",
  resetting: "restart",
};

/**
 * Whether the firmware of the release can read the storage of the board. The
 * two last results are kinds of an `InstallationError`.
 */
export type StorageResult =
  "readable" | "unknown" | "other-storage-format" | "other-flash-layout";

/** Compares the storage of the board with the release. Leaves the port closed. */
export type StorageCheck = (port: SerialPortLike) => Promise<StorageResult>;

interface InstallerOptions {
  readonly storage?: StorageCheck | undefined;
  /** nanoflash refuses a board with another partition table, and changes nothing. */
  readonly expectedTable?: ExpectedPartitionTable | undefined;
  /** The USB vendors to show, if the manifest has no USB identifiers. */
  readonly bridges?: readonly number[];
  readonly load?: () => Promise<Library>;
}

/**
 * Writes the files of one manifest to one board with nanoflash. The code of
 * this class holds no protocol (decision record 0006).
 */
export class Installer {
  readonly #address: string;
  readonly #size: number;
  readonly #expectedTable: ExpectedPartitionTable | undefined;
  readonly #bridges: readonly number[];
  readonly #storage: StorageCheck | undefined;
  readonly #load: () => Promise<Library>;
  #ready: Promise<Ready> | undefined;
  #inBootloader = false;
  /** The port of a board that did not give its storage format. */
  #uncheckedPort: SerialPortLike | undefined;

  /** `size` is the number of bytes that the installer writes. */
  constructor(
    address: string,
    size: number,
    {
      expectedTable,
      bridges = [],
      storage,
      load = () => import("nanoflash"),
    }: InstallerOptions = {},
  ) {
    this.#address = address;
    this.#size = size;
    this.#expectedTable = expectedTable;
    this.#bridges = bridges;
    this.#storage = storage;
    this.#load = load;
  }

  /**
   * Loads nanoflash and the manifest. Call it before the action of the user,
   * because a browser shows the list of ports only a short time after an action.
   */
  prepare(): Promise<Ready> {
    this.#ready ??= this.#load()
      .then(async (library) => ({
        library,
        manifest: await library.prepare(this.#address),
      }))
      .catch((error: unknown) => {
        this.#ready = undefined;
        throw error;
      });
    return this.#ready;
  }

  /**
   * Asks for a port, then writes the files to the board. The browser shows the
   * ports that fit the board, or all ports: a board can have another bridge.
   */
  async install(
    /** The time of a step without `completed` is not known. */
    progress: (step: InstallationStep, completed?: number) => void,
    {
      allPorts = false,
      log,
    }: { allPorts?: boolean; log?: (line: string) => void } = {},
  ): Promise<InstallationResult> {
    // nanoflash reports `connecting` after it opened the port and read each file.
    let contacted = false;
    let compared = false;
    const done = new Map<string, number>();
    const report = ({ stage, offset, done: bytes }: ProgressEvent) => {
      const step = STEP_OF_STAGE[stage];
      contacted = true;
      compared ||= step === "verification";
      if (stage === "writing" || stage === "verifying")
        done.set(`${stage} ${offset}`, bytes);
      let sum = 0;
      for (const [key, value] of done) if (key.startsWith(stage)) sum += value;
      progress(step, Math.min(1, sum / this.#size));
    };
    try {
      const { library, manifest } = await this.prepare();
      const uncheckedPort = this.#uncheckedPort;
      this.#uncheckedPort = undefined;
      const port =
        uncheckedPort ??
        (await library.requestPort(allPorts ? [] : this.#filtersOf(manifest)));
      // The page asked the firmware before the board went to its boot loader.
      if (this.#storage && !uncheckedPort && !this.#inBootloader) {
        progress("storage");
        const storage = await this.#storage(port);
        if (storage === "unknown") {
          this.#uncheckedPort = port;
          return { name: "unknown-storage" };
        }
        if (storage !== "readable")
          throw Object.assign(new Error(storage), { kind: storage });
      }
      progress("download", 0);
      const table = this.#expectedTable;
      const result = await manifest.flash({
        port,
        onProgress: report,
        ...(log && { onMessage: log }),
        ...(table ? { expectPartitionTable: table } : {}),
      });
      this.#inBootloader = false;
      if (log) for (const line of linesOf(result)) log(line);
      return { name: "done", restarted: !hasFailedReset(result), compared };
    } catch (error) {
      const kind = kindOf(error);
      // Each file is on the board, so only the restart is missing.
      if (placeOf(error) === "resetting into the application") {
        this.#inBootloader = false;
        return { name: "done", restarted: false, compared };
      }
      // Without an answer of nanoflash, a contact with the board is a possible change.
      const written = changeOf(error) ?? contacted;
      if (kind === "not-granted" && !written && (await this.#hasSecondPort())) {
        this.#inBootloader = true;
        return { name: "bootloader" };
      }
      // The user can press the reset button, or connect the board again.
      if (kind !== "no-port-chosen") this.#inBootloader = false;
      throw new InstallationError(error, written);
    }
  }

  #filtersOf({ filters, bootloaderFilters }: Prepared): Prepared["filters"] {
    if (this.#inBootloader) return bootloaderFilters;
    if (filters.length > 0) return filters;
    return this.#bridges.map((usbVendorId) => ({ usbVendorId }));
  }

  /** Whether the board has another USB identity in its boot loader. */
  async #hasSecondPort(): Promise<boolean> {
    const { manifest } = await this.prepare();
    return manifest.bootloaderFilters.length > 0;
  }
}

/** The report without the serial number of the USB device: users publish logs. */
function linesOf({ chip, warnings }: FlashReport): string[] {
  const { chip: name, flashSize } = chip;
  const size = flashSize === null ? "" : `, ${flashSize} bytes of flash memory`;
  return [`${name}${size}`, ...warnings.map(({ message }) => message)];
}

function hasFailedReset({ warnings }: FlashReport): boolean {
  return warnings.some(({ kind }) => kind === "reset-failed");
}
