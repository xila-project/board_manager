import {
  BoardError,
  type Application,
  type Board,
  type CatalogEntry,
  type Progress,
  type Settings,
} from "../board/board.ts";
import { presentationOf } from "../board/presentation.ts";
import { TIME_ZONES } from "../board/time_zones.ts";
import { english } from "../locales/english.ts";
import { Registry, type Package } from "../registry/registry.ts";
import type { BoardSession } from "./board_session.ts";
import { ConnectionError, connectionErrorOf } from "./connection.ts";
import type { Operation, Report, Result, Step } from "./console_module.ts";

type RequestName = Result["request"];

/** The text of the board. A lost part has its own line. */
function readReport({ text, isComplete }: Report): string {
  return isComplete ? text : `${text}\n${english.operations.incomplete}`;
}

function boardErrorOf(error: unknown): BoardError {
  const { code, message, report } = connectionErrorOf(error);
  // The user cannot accept a service that is not in the text.
  if (code === "consent-needed" && !report?.isComplete)
    return new BoardError("unknown-services");
  return new BoardError(code, message, report && readReport(report));
}

/**
 * A board that is connected with a cable. The browser module of `tools` has each
 * rule and each sequence (decision record 0006).
 */
export class SerialBoard implements Board {
  readonly note = english.operations.note;
  readonly installationNote = english.operations.installationNote;
  readonly passwordNote = english.settings.passwordNote;
  readonly timeZones: readonly string[];
  readonly #session: BoardSession;
  readonly #registry = new Registry();
  /** The files of the question that the user reads. */
  #asked: { readonly entry: CatalogEntry; readonly files: Package } | undefined;

  constructor(session: BoardSession) {
    this.#session = session;
    this.timeZones = TIME_ZONES.filter((name) => session.timeZone(name));
  }

  get canChange(): boolean {
    return this.#session.snapshot.status.state === "privileged";
  }

  get needsRestart(): boolean {
    return this.#session.needsRestart;
  }

  async freeStorage(): Promise<number | undefined> {
    const { storageFree } = await this.#session.describe().catch((error) => {
      throw boardErrorOf(error);
    });
    return storageFree;
  }

  async applications(): Promise<readonly Application[]> {
    const { applications } = await this.#manage({ request: "applications" });
    return applications
      .map(({ name, origin }) => ({
        ...presentationOf(name),
        ...(origin && { version: origin.version }),
      }))
      .sort((left, right) =>
        left.displayName.localeCompare(right.displayName, "en"),
      );
  }

  catalog(): Promise<readonly CatalogEntry[]> {
    return this.#registry.catalog();
  }

  necessaryStorage(): undefined {
    return undefined;
  }

  /**
   * The first transfer never has a consent: only the board knows what the user
   * must accept. After the consent, the board gets the same bytes again.
   */
  async install(
    entry: CatalogEntry,
    progress: Progress,
    areServicesAccepted: boolean,
  ): Promise<string | undefined> {
    const asked =
      areServicesAccepted && this.#asked?.entry === entry
        ? this.#asked.files
        : undefined;
    this.#asked = undefined;
    progress("download", 0);
    const files =
      asked ??
      (await this.#registry.download(entry, (completed) =>
        progress("download", completed),
      ));
    try {
      await this.#manage(
        {
          request: "install",
          archive: files.archive,
          registryFiles: files.registryFiles,
          time: Date.now(),
          allowServices: asked !== undefined,
        },
        (step) =>
          progress(
            step.step,
            step.step === "send" ? step.sent / Math.max(1, step.total) : 0,
          ),
      );
    } catch (error) {
      const { kind, report } = error as BoardError;
      if (kind !== "consent-needed" || asked) throw error;
      this.#asked = { entry, files };
      return report;
    }
    const { applications } = await this.#manage({ request: "applications" });
    const present = applications.find(({ name }) => name === entry.name);
    if (present?.origin?.archiveDigest !== files.digest)
      throw new BoardError("other-archive");
    return undefined;
  }

  async remove(name: string): Promise<void> {
    await this.#manage({ request: "remove-application", name });
  }

  async recover(): Promise<void> {
    await this.#manage({ request: "recover" });
  }

  async settings(): Promise<Settings> {
    const { settings } = await this.#manage({ request: "settings" });
    const { timeZone, ...others } = settings;
    return {
      ...others,
      ...(timeZone && { timeZone: timeZone.name ?? timeZone.rule }),
    } as Settings;
  }

  async changeSettings({ timeZone, ...others }: Settings): Promise<void> {
    const zone = timeZone && this.#session.timeZone(timeZone);
    if (timeZone !== undefined && !zone)
      throw new BoardError("invalid-time-zone");
    await this.#manage({
      request: "change-settings",
      ...others,
      ...(zone && { timeZone: zone }),
    });
    this.#session.needsRestart = true;
  }

  async setNetwork(name: string, password: string | null): Promise<void> {
    await this.#manage({ request: "set-wifi", name, password });
    this.#session.needsRestart = true;
  }

  /** The session ends after this: only a new one shows that the board is ready. */
  async restart(): Promise<void> {
    try {
      await this.#session.restart();
    } catch (error) {
      throw boardErrorOf(error);
    }
  }

  async #manage<Name extends RequestName>(
    operation: Operation & { readonly request: Name },
    onStep?: (step: Step) => void,
  ): Promise<Extract<Result, { readonly request: Name }>> {
    try {
      const result = await this.#session.manage(operation, onStep);
      if (result.request !== operation.request)
        throw new ConnectionError("protocol");
      return result as Extract<Result, { readonly request: Name }>;
    } catch (error) {
      throw boardErrorOf(error);
    }
  }
}
