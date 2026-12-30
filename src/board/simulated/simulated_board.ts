import {
  BoardError,
  freeStorage,
  INSTALLATION_STEPS,
  type Application,
  type Board,
  type BoardDescription,
  type CatalogEntry,
  type Progress,
  type Settings,
} from "../board.ts";
import { readTag, RELEASE } from "../../firmware/release.ts";
import { english } from "../../locales/english.ts";
import { checkNetwork, checkSettings, necessaryStorage } from "./limits.ts";
import { previousVersion, SIMULATED_CATALOG } from "./catalog.ts";
import { TIME_ZONES } from "../time_zones.ts";

/** Waits for a number of milliseconds. The tests give a function that does not wait. */
export type Wait = (milliseconds: number) => Promise<void>;

const wait: Wait = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

// A step takes the same short time for each size: the demonstration is faster
// than a board, and the page says so.
const PARTS = 5;
const PART_MILLISECONDS = 110;
const DURATION_MILLISECONDS = PARTS * PART_MILLISECONDS;

// The storage of the WT32-SC01 Plus (its layout.toml in xila-project/platforms).
const STORAGE_SIZE = 4_063_232;
// The files of the system in the image of the release, and 1.9 MB of files of
// the user. The remaining storage is too small for the largest application.
const OTHER_FILES = 460_000 + 1_900_000;

const current = (name: string): CatalogEntry => {
  const entry = SIMULATED_CATALOG.find((candidate) => candidate.name === name);
  if (entry === undefined) throw new Error(`no application ${name}`);
  return entry;
};

/**
 * A WT32-SC01 Plus that exists only in the memory of the page. It uses no
 * serial port and no network, and a new visit starts it again. It has only the
 * functions of the released image of this board, which has Wi-Fi, a time server
 * and the names of the time zones.
 */
export class SimulatedBoard implements Board {
  readonly #wait: Wait;
  readonly #installed = new Map<string, CatalogEntry>(
    [
      previousVersion("dev.xila.calculator"),
      current("dev.xila.clock"),
      current("dev.xila.digits"),
      current("dev.xila.hardware-lab"),
      previousVersion("dev.xila.pixel-painter"),
      current("dev.xila.text-editor"),
      current("dev.xila.tile-merge"),
    ].map((entry) => [entry.name, entry]),
  );
  readonly canChange = true;
  readonly note = english.demonstration.faster;
  readonly installationNote = english.demonstration.faster;
  readonly necessaryStorage = necessaryStorage;
  readonly timeZones = TIME_ZONES;
  readonly passwordNote = english.demonstration.password;
  #settings: Settings = {
    timeZone: "Europe/Paris",
    timeServers: ["pool.ntp.org"],
    hostName: "xila",
  };
  #busy = false;
  #needsRestart = false;

  constructor(waitFor: Wait = wait) {
    this.#wait = waitFor;
  }

  get description(): BoardDescription {
    let applications = 0;
    for (const { size } of this.#installed.values()) applications += size;
    return {
      identifier: "wt32-sc01-plus",
      name: "WT32-SC01 Plus",
      chip: "ESP32-S3",
      connection: "native",
      firmware: { version: "0.1.0", ...readTag(RELEASE.tag) },
      storage: { size: STORAGE_SIZE, applications, other: OTHER_FILES },
    };
  }

  get needsRestart(): boolean {
    return this.#needsRestart;
  }

  freeStorage(): Promise<number> {
    return Promise.resolve(freeStorage(this.description));
  }

  catalog(): Promise<readonly CatalogEntry[]> {
    return Promise.resolve(SIMULATED_CATALOG);
  }

  applications(): Promise<readonly Application[]> {
    return Promise.resolve(
      [...this.#installed.values()].sort((left, right) =>
        left.displayName.localeCompare(right.displayName, "en"),
      ),
    );
  }

  install(entry: CatalogEntry, progress: Progress): Promise<undefined> {
    return this.#operate(async () => {
      if (this.necessaryStorage(entry) > freeStorage(this.description))
        throw new BoardError("storage-full");
      for (const step of INSTALLATION_STEPS)
        for (let part = 0; part < PARTS; part += 1) {
          progress(step, part / PARTS);
          await this.#wait(PART_MILLISECONDS);
        }
      this.#installed.set(entry.name, entry);
      return undefined;
    });
  }

  remove(name: string): Promise<void> {
    return this.#operate(async () => {
      if (!this.#installed.has(name))
        throw new BoardError("unknown-application");
      await this.#wait(DURATION_MILLISECONDS);
      this.#installed.delete(name);
    });
  }

  recover(): Promise<void> {
    return this.#operate(() => this.#wait(DURATION_MILLISECONDS));
  }

  restart(): Promise<void> {
    return this.#operate(async () => {
      await this.#wait(DURATION_MILLISECONDS);
      this.#needsRestart = false;
    });
  }

  settings(): Promise<Settings> {
    return Promise.resolve(this.#settings);
  }

  changeSettings(changes: Settings): Promise<void> {
    return this.#operate(async () => {
      checkSettings(changes);
      await this.#wait(DURATION_MILLISECONDS);
      this.#settings = { ...this.#settings, ...changes };
      this.#needsRestart = true;
    });
  }

  setNetwork(name: string, password: string | null): Promise<void> {
    return this.#operate(async () => {
      checkNetwork(name, password);
      await this.#wait(DURATION_MILLISECONDS);
      this.#needsRestart = true;
    });
  }

  async #operate<Value>(operation: () => Promise<Value>): Promise<Value> {
    if (this.#busy) throw new BoardError("busy");
    this.#busy = true;
    try {
      return await operation();
    } finally {
      this.#busy = false;
    }
  }
}
