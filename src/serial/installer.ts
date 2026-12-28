import type {
  ExpectedPartitionTable,
  FlashReport,
  Prepared,
  ProgressEvent,
} from "nanoflash";

export const INSTALLATION_STEPS = [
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
  | { readonly name: "bootloader" };

const STEP_OF_STAGE: Record<ProgressEvent["stage"], InstallationStep> = {
  connecting: "connection",
  erasing: "writing",
  writing: "writing",
  verifying: "verification",
  resetting: "restart",
};

interface InstallerOptions {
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
  readonly #load: () => Promise<Library>;
  #ready: Promise<Ready> | undefined;
  #inBootloader = false;

  /** `size` is the number of bytes that the installer writes. */
  constructor(
    address: string,
    size: number,
    {
      expectedTable,
      bridges = [],
      load = () => import("nanoflash"),
    }: InstallerOptions = {},
  ) {
    this.#address = address;
    this.#size = size;
    this.#expectedTable = expectedTable;
    this.#bridges = bridges;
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
    progress: (step: InstallationStep, completed: number) => void,
    { allPorts = false } = {},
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
      const port = await library.requestPort(
        allPorts ? [] : this.#filtersOf(manifest),
      );
      progress("download", 0);
      const table = this.#expectedTable;
      const result = await manifest.flash({
        port,
        onProgress: report,
        ...(table ? { expectPartitionTable: table } : {}),
      });
      this.#inBootloader = false;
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

function hasFailedReset({ warnings }: FlashReport): boolean {
  return warnings.some(({ kind }) => kind === "reset-failed");
}
