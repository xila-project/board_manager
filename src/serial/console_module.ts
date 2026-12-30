import type * as Module from "./xila_tools_browser/xila_tools_browser.js";

export type {
  Application,
  ConsoleError,
  ConsoleEvent,
  ErrorCode,
  Identity,
  Operation,
  Options,
  Report,
  Result,
  SessionState,
  Settings,
  Status,
  Step,
} from "./xila_tools_browser/xila_tools_browser.js";

/** The functions of a session that the page uses. */
export type ConsoleSession = Omit<
  Module.ConsoleSession,
  | "list"
  | "read"
  | "remove"
  | "run"
  | "statistics"
  | "write"
  | typeof Symbol.dispose
>;

/**
 * The version of the console protocol of the browser module. The module does not
 * give it. `scripts/pin_release.ts` refuses a release with an older version.
 */
export const CONSOLE_PROTOCOL = 5;

/** The browser module of xila-project/tools, which has the protocol (decision record 0006). */
export interface ConsoleModule {
  readonly ConsoleSession: new (options?: Module.Options) => ConsoleSession;
  readonly serialSettings: typeof Module.serialSettings;
  readonly timeZone: typeof Module.timeZone;
}

/** Loads the module with its WebAssembly, when a person connects a board. */
export async function loadConsole(): Promise<ConsoleModule> {
  const module = await import("./xila_tools_browser/xila_tools_browser.js");
  await module.default();
  return module;
}
