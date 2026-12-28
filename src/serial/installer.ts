import type { FlashReport, Prepared, ProgressEvent } from "nanoflash";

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

/**
 * These errors stop nanoflash after the contact with the board and before the
 * first write. They do not say what nanoflash was doing.
 */
const KINDS_BEFORE_WRITE: ReadonlySet<string> = new Set([
  "flash-too-small",
  "no-bootloader",
  "no-sync",
  "not-in-download-mode",
  "wrong-chip",
]);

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

/**
 * Installs one manifest on one board with nanoflash. The code of this class
 * holds no protocol (decision record 0006).
 */
export class Installer {
  readonly #address: string;
  readonly #size: number;
  readonly #load: () => Promise<Library>;
  #ready: Promise<Ready> | undefined;
  #inBootloader = false;

  /** `size` is the number of bytes that the installation writes. */
  constructor(
    address: string,
    size: number,
    load: () => Promise<Library> = () => import("nanoflash"),
  ) {
    this.#address = address;
    this.#size = size;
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

  /** Asks for a port, then erases the board and installs the files on it. */
  async install(
    progress: (step: InstallationStep, completed: number) => void,
  ): Promise<InstallationResult> {
    // nanoflash reports `connecting` after it opened the port and read each file.
    let contacted = false;
    let written = false;
    let compared = false;
    const done = new Map<string, number>();
    const report = ({ stage, offset, done: bytes }: ProgressEvent) => {
      const step = STEP_OF_STAGE[stage];
      contacted = true;
      written ||= step === "writing";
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
        this.#inBootloader ? manifest.bootloaderFilters : manifest.filters,
      );
      progress("download", 0);
      const result = await manifest.flash({ port, onProgress: report });
      this.#inBootloader = false;
      return { name: "done", restarted: !hasFailedReset(result), compared };
    } catch (error) {
      const kind = kindOf(error);
      // Each file is on the board, so only the restart is missing.
      if (placeOf(error) === "resetting into the application") {
        this.#inBootloader = false;
        return { name: "done", restarted: false, compared };
      }
      // nanoflash reports the progress of a write only after its first block.
      written ||=
        contacted &&
        placeOf(error) !== "connecting" &&
        !KINDS_BEFORE_WRITE.has(kind);
      if (kind === "not-granted" && !written && (await this.#hasSecondPort())) {
        this.#inBootloader = true;
        return { name: "bootloader" };
      }
      // The user can press the reset button, or connect the board again.
      if (kind !== "no-port-chosen") this.#inBootloader = false;
      throw new InstallationError(error, written);
    }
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
