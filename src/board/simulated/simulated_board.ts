import {
  BoardError,
  freeStorage,
  INSTALLATION_STEPS,
  REMOVAL_STEPS,
  RESTART_STEPS,
  SETTINGS_STEPS,
  type Application,
  type Board,
  type BoardDescription,
  type CatalogEntry,
  type Progress,
  type Settings,
} from "../board.ts";
import { estimate, findFault } from "./limits.ts";
import { previousVersion, SIMULATED_CATALOG } from "./catalog.ts";

/** Waits for a number of milliseconds. The tests give a function that does not wait. */
export type Wait = (milliseconds: number) => Promise<void>;

const wait: Wait = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

// A step takes the same short time for each size: the demonstration is faster
// than a board, and the page says so.
const PARTS = 5;
const PART_MILLISECONDS = 110;

// The storage of the WT32-SC01 (its layout.toml in xila-project/platforms).
const STORAGE_SIZE = 832 * 1024;
const OTHER_FILES = 74_000;

const current = (name: string): CatalogEntry => {
  const entry = SIMULATED_CATALOG.find((candidate) => candidate.name === name);
  if (entry === undefined) throw new Error(`no application ${name}`);
  return entry;
};

/**
 * A WT32-SC01 that exists only in the memory of the page. It uses no serial
 * port and no network, and a new visit starts it again.
 */
export class SimulatedBoard implements Board {
  readonly #wait: Wait;
  readonly #installed = new Map<string, Application>(
    [
      previousVersion("dev.xila.calculator"),
      current("dev.xila.clock"),
      previousVersion("dev.xila.pixel-painter"),
    ].map((entry) => [entry.name, entry]),
  );
  readonly estimate = estimate;
  readonly checkSettings = findFault;
  #settings: Settings = {
    timeZone: "Europe/Paris",
    timeServer: "pool.ntp.org",
    network: "",
  };
  #busy = false;

  constructor(waitFor: Wait = wait) {
    this.#wait = waitFor;
  }

  describe(): Promise<BoardDescription> {
    let applications = 0;
    for (const { size } of this.#installed.values()) applications += size;
    return Promise.resolve({
      identifier: "wt32-sc01",
      name: "WT32-SC01",
      chip: "ESP32",
      connection: "bridge",
      firmware: { version: "0.1.0", date: "2026-12-22", commit: "55a8ca2d63" },
      storage: { size: STORAGE_SIZE, applications, other: OTHER_FILES },
    });
  }

  applications(): Promise<readonly Application[]> {
    return Promise.resolve(
      [...this.#installed.values()].sort((left, right) =>
        left.displayName.localeCompare(right.displayName, "en"),
      ),
    );
  }

  install(
    entry: CatalogEntry,
    progress: Progress<(typeof INSTALLATION_STEPS)[number]>,
  ): Promise<void> {
    return this.#operate(async () => {
      if (this.estimate(entry).storage > freeStorage(await this.describe()))
        throw new BoardError("storage-full");
      await this.#simulate(INSTALLATION_STEPS, progress);
      this.#installed.set(entry.name, entry);
    });
  }

  remove(
    name: string,
    progress: Progress<(typeof REMOVAL_STEPS)[number]>,
  ): Promise<void> {
    return this.#operate(async () => {
      if (!this.#installed.has(name))
        throw new BoardError("unknown-application");
      await this.#simulate(REMOVAL_STEPS, progress);
      this.#installed.delete(name);
    });
  }

  restart(progress: Progress<(typeof RESTART_STEPS)[number]>): Promise<void> {
    return this.#operate(() => this.#simulate(RESTART_STEPS, progress));
  }

  settings(): Promise<Settings> {
    return Promise.resolve(this.#settings);
  }

  saveSettings(
    settings: Settings,
    progress: Progress<(typeof SETTINGS_STEPS)[number]>,
  ): Promise<void> {
    return this.#operate(async () => {
      await this.#simulate(SETTINGS_STEPS, progress);
      this.#settings = { ...settings, network: "" };
    });
  }

  async #operate(operation: () => Promise<void>): Promise<void> {
    if (this.#busy) throw new BoardError("busy");
    this.#busy = true;
    try {
      await operation();
    } finally {
      this.#busy = false;
    }
  }

  async #simulate<Step extends string>(
    steps: readonly Step[],
    progress: Progress<Step>,
  ): Promise<void> {
    for (const step of steps)
      for (let part = 0; part < PARTS; part += 1) {
        progress(step, part / PARTS);
        await this.#wait(PART_MILLISECONDS);
      }
  }
}
