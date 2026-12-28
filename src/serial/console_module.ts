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
  /** In bytes. Only after the sign-in. */
  readonly storageSize?: number;
  readonly storageFree?: number;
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
  /** The state changed without a request. */
  | { readonly type: "status"; readonly status: Status }
  | { readonly type: "text"; readonly text: Uint8Array }
  /** The session is over. It ends the present request too. */
  | { readonly type: "closed"; readonly error?: ConsoleError };

/** Each request throws a `ConsoleError` when it cannot start. */
export interface ConsoleSession {
  free(): void;
  receive(bytes: Uint8Array, now: number): void;
  advance(now: number): void;
  nextDeadline(): number | undefined;
  takeOutput(): Uint8Array<ArrayBuffer> | undefined;
  nextEvent(): ConsoleEvent | undefined;
  open(): void;
  describe(): void;
  authenticate(userName: string, password: string): void;
  createFirstAccount(userName: string, password: string): void;
  enable(): void;
  end(): void;
  interrupt(): void;
}

export interface ConsoleModule {
  readonly ConsoleSession: new () => ConsoleSession;
}

/**
 * Loads the module. The value is missing, because the module has no release:
 * the page then does not show the connection to a board. The build with the
 * test double replaces this file (`vite.config.ts`).
 */
export const loadConsole: (() => Promise<ConsoleModule>) | undefined =
  undefined;
