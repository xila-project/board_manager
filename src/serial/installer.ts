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

/** These errors stop nanoflash before it changes the flash memory. */
const KINDS_BEFORE_WRITE: ReadonlySet<string> = new Set([
  "checksum-mismatch",
  "flash-too-small",
  "image-source",
  "no-bootloader",
  "no-sync",
  "not-granted",
  "not-in-download-mode",
  "wrong-chip",
]);

/** An installation stopped. */
export class InstallationError extends Error {
  /** The kind of the error of nanoflash, or `unknown`. */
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

/** An error without a known place counts as one after the first write. */
function isBeforeWrite(error: unknown): boolean {
  const during = error instanceof Error && "during" in error && error.during;
  return during === "connecting" || KINDS_BEFORE_WRITE.has(kindOf(error));
}

function kindOf(error: unknown): string {
  return error instanceof Error && "kind" in error
    ? String(error.kind)
    : "unknown";
}

export type InstallationResult =
  | { readonly name: "done"; readonly restarted: boolean }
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
    let started = false;
    let written = false;
    const done = new Map<string, number>();
    const report = ({ stage, offset, done: bytes }: ProgressEvent) => {
      const step = STEP_OF_STAGE[stage];
      written ||= step === "writing";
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
      started = true;
      const result = await manifest.flash({ port, onProgress: report });
      this.#inBootloader = false;
      return { name: "done", restarted: !hasFailedReset(result) };
    } catch (error) {
      // nanoflash reports the progress of a write after its first block.
      written ||= started && !isBeforeWrite(error);
      if (kindOf(error) === "not-granted" && !written) {
        this.#inBootloader = true;
        return { name: "bootloader" };
      }
      // The user can press the reset button, or connect the board again.
      if (kindOf(error) !== "no-port-chosen") this.#inBootloader = false;
      throw new InstallationError(error, written);
    }
  }
}

function hasFailedReset({ warnings }: FlashReport): boolean {
  return warnings.some(({ kind }) => kind === "reset-failed");
}
