/**
 * The browser module of xila-project/tools, which has the protocol of the
 * console (decision record 0006). These types are a copy of its approved
 * interface, without the requests that the page does not use. Replace them with
 * the types of the module when it has a release.
 */
export type SessionState =
  /** No account exists. */
  | "account-required"
  | "sign-in-required"
  /** Signed in, but the board does not permit its management. */
  | "disabled"
  /** Can read, cannot change the board. */
  | "unprivileged"
  | "privileged";

export interface Status {
  readonly state: SessionState;
  readonly fileTransfer: boolean;
  readonly debugging: boolean;
}

/** A value is missing when the firmware does not have it. */
export interface Identity {
  readonly board?: string;
  readonly version?: string;
  readonly commit?: string;
  readonly buildDate?: string;
  readonly target?: string;
  readonly flashLayout?: string;
  readonly locale?: string;
  /** The format of the storage that this firmware reads and writes. */
  readonly storageFormat?: number;
  /** In bytes. Only after the sign-in. */
  readonly storageSize?: number;
  readonly storageFree?: number;
  /**
   * The user of the session. Only after the sign-in. It is `root` for a member
   * of `sudo` who signed in through this session.
   */
  readonly userName?: string;
}

export type ErrorCode =
  | "busy"
  | "not-permitted"
  | "invalid-argument"
  | "too-long"
  | "credentials-too-long"
  | "authentication-failed"
  | "too-large"
  | "permission-denied"
  | "not-found"
  | "unsupported"
  | "failed"
  | "transfer-damaged"
  | "no-answer"
  | "board-older"
  | "module-older"
  | "not-available"
  | "protocol";

export interface ConsoleError {
  readonly code: ErrorCode;
  readonly message: string;
}

export type Result =
  | {
      readonly request:
        "open" | "authenticate" | "create-first-account" | "enable";
      readonly status: Status;
    }
  | { readonly request: "describe"; readonly identity: Identity };

export type ConsoleEvent =
  | { readonly type: "completed"; readonly result: Result }
  | { readonly type: "failed"; readonly error: ConsoleError }
  | { readonly type: "progress"; readonly bytes: number }
  /**
   * The state changed without a request. It comes before the event that ends the
   * next request.
   */
  | { readonly type: "status"; readonly status: Status }
  | { readonly type: "text"; readonly text: Uint8Array }
  /** The session is over. It ends the present request too. */
  | { readonly type: "closed"; readonly error?: ConsoleError };

export interface Options {
  /** The longest frame. `short` is the default, and safe on each board. */
  readonly frames?: "short" | "long";
  /** The milliseconds without an answer before `no-answer`. 10,000 without it. */
  readonly answerTimeout?: number;
  /** The largest file to read, in bytes. */
  readonly maximumSize?: number;
}

/** Each request throws a `ConsoleError` when it cannot start. */
export interface ConsoleSession {
  free(): void;
  receive(bytes: Uint8Array, now: number): void;
  /** Necessary before each request too: a request does not know the time. */
  advance(now: number): void;
  /** It can be in the past. */
  nextDeadline(): number | undefined;
  /** The time of the last answer to a request or to a sign of the session. */
  lastAnswer(): number | undefined;
  takeOutput(): Uint8Array<ArrayBuffer> | undefined;
  nextEvent(): ConsoleEvent | undefined;
  open(): void;
  describe(): void;
  authenticate(userName: string, password: string): void;
  /**
   * Throws `invalid-argument` before it sends a password that no board accepts.
   * The board gives this code too, for the name or for the password.
   */
  createFirstAccount(userName: string, password: string): void;
  enable(): void;
  end(): void;
  interrupt(): void;
}

/** For `SerialPort.open` and `SerialPort.setSignals`. */
export interface SerialSettings {
  readonly baudRate: number;
  readonly dataTerminalReady: boolean;
  readonly requestToSend: boolean;
}

export interface ConsoleModule {
  /** Loads the WebAssembly. Necessary before each other use of the module. */
  default(source?: string | URL): Promise<void>;
  serialSettings(): SerialSettings;
  readonly ConsoleSession: new (options?: Options) => ConsoleSession;
}

/**
 * Imports the module, waits for its `default`, then returns it. The value is
 * missing, because the module has no release: the page then does not show the
 * connection to a board. The build with the test double replaces this file
 * (`configuration/console_module.ts`).
 */
export const loadConsole: (() => Promise<ConsoleModule>) | undefined =
  undefined;
