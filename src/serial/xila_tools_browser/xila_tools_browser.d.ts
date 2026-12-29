/* tslint:disable */
/* eslint-disable */
/** For `SerialPort.open` and `SerialPort.setSignals`. The same for each board. */
export interface SerialSettings {
    readonly baudRate: number;
    readonly dataTerminalReady: boolean;
    readonly requestToSend: boolean;
}

export type SessionState =
/** No account exists: `createFirstAccount`. */
| "account-required"
/** `authenticate`. */
| "sign-in-required"
/** Signed in, but the board does not allow management: `enable`. */
| "disabled"
/** Can read, and cannot write, remove or run. */
| "unprivileged"
/** Can do everything. */
| "privileged";

export interface Status {
    readonly state: SessionState;
    readonly fileTransfer: boolean;
    readonly debugging: boolean;
}

/** The board and its firmware. A value is missing when the board does not give it. */
export interface Identity {
    readonly board?: string;
    readonly version?: string;
    readonly commit?: string;
    /** `YYYY-MM-DD` in UTC. */
    readonly buildDate?: string;
    /** Rust target. */
    readonly target?: string;
    /** `sha256:` and 64 digits. */
    readonly flashLayout?: string;
    readonly locale?: string;
    /**
     * Number that identifies the storage formats of the firmware. It says nothing about
     * the content of the storage. Without it, do not call the storage compatible.
     */
    readonly storageFormat?: number;
    /** Bytes. Only after the sign-in. */
    readonly storageSize?: number;
    /** Bytes. Only after the sign-in. */
    readonly storageFree?: number;
    /**
     * User of the session. Only after the sign-in. A member of the group `sudo` who
     * signed in with `authenticate` has a session of `root`.
     */
    readonly userName?: string;
}

export type EntryKind =
| "file"
| "directory"
| "character-device"
| "block-device"
| "pipe"
| "socket"
| "symbolic-link";

export interface Statistics {
    readonly kind: EntryKind;
    readonly size: number;
}

export interface Entry extends Statistics {
    /**
     * The board gives this text without a check. It can be empty or `..`, and it can have
     * `/` or control characters. Check it before you make a path or a file name from it.
     */
    readonly name: string;
}

export interface Application {
    /** For example `dev.xila.clock`. */
    readonly name: string;
    /**
     * The source of the application. It is missing when the module cannot read the record
     * of the board. `remove-application` works then too.
     */
    readonly origin?: {
        readonly version: string;
        /** The repository on the board. Without it, the archive was a local one. */
        readonly repository?: string;
        /** 64 hexadecimal digits of the SHA-256. */
        readonly archiveDigest: string;
    };
}

/** The text of a program of the board, for a person. It can be empty. */
export interface Report {
    readonly text: string;
    /** False when a part of the text is damaged, lost, or too long. */
    readonly isComplete: boolean;
}

export interface TimeZone {
    /** Only for a person, for example `Europe/Paris`. */
    readonly name?: string | undefined;
    /** In the format of the POSIX variable `TZ`, for example `CET-1CEST,M3.5.0,M10.5.0/3`. */
    readonly rule: string;
}

export interface Settings {
    /** `timeZone(name)` makes it from a name. */
    readonly timeZone?: TimeZone | undefined;
    /** 1 to 3 names or addresses. */
    readonly timeServers?: readonly string[] | undefined;
    /** Name on the local network, without `.local`: letters, digits and `-`. */
    readonly hostName?: string | undefined;
}

/**
 * What `manage` does. A change needs the state `privileged`. A value of another type
 * throws `invalid-argument`, or the code of the value.
 */
export type Operation =
/** List the installed applications, in the order of their names. */
| { readonly request: "applications" }
/**
 * Install an application, or update it when the board has it. The same operation again
 * continues after a lost connection.
 */
| {
    readonly request: "install";
    readonly archive: Uint8Array;
    /**
     * Path and content of `root.json`, `index.json`, the entry of the archive, each
     * file of `roots` and of the `rotations` of the package, and the signature of each
     * one (`.sig`). A path is the one in the registry, for example
     * `packages/dev/xila/clock/1.0.0.json`. The module sends only the necessary files.
     */
    readonly registryFiles: readonly (readonly [path: string, content: Uint8Array])[];
    /** Necessary for a new application when the board has more than one repository. */
    readonly repository?: string | undefined;
    /** `Date.now()`. The clock of the board gets this time. See `invalid-time`. */
    readonly time: number;
    /** The person accepted the services that the error `consent-needed` reports. */
    readonly allowServices?: boolean | undefined;
}
/** Remove an application. The data of the users stays. */
| { readonly request: "remove-application"; readonly name: string }
/** End an interrupted installation, update or removal. */
| { readonly request: "recover" }
/** Read the settings. A setting is missing when the board uses its default. */
| { readonly request: "settings" }
/**
 * Change the settings that have a value: at least one. The board uses them after
 * `restart`. After a lost connection, send the operation again.
 */
| ({ readonly request: "change-settings" } & Settings)
/**
 * Replace the Wi-Fi network. The board uses it after `restart`. After a lost connection,
 * the result is not known: send the operation again.
 */
| {
    readonly request: "set-wifi";
    readonly name: string;
    /** `null` is a network without a password. The module keeps no copy. */
    readonly password: string | null;
}
/** Restart the board. `closed` follows. When the port disappears, use `interrupt`. */
| { readonly request: "restart" };

export type Result =
| {
    readonly request: "open" | "authenticate" | "create-first-account" | "enable";
    readonly status: Status;
}
| { readonly request: "describe"; readonly identity: Identity }
| { readonly request: "statistics"; readonly statistics: Statistics }
| { readonly request: "list"; readonly entries: readonly Entry[] }
/** The digest of the content is correct. */
| { readonly request: "read"; readonly content: Uint8Array<ArrayBuffer> }
| { readonly request: "write" | "remove" | "set-wifi" | "restart" }
| { readonly request: "applications"; readonly applications: readonly Application[] }
| {
    readonly request: "install";
    readonly installed: { readonly application: Application; readonly report: Report };
}
| { readonly request: "remove-application" | "recover"; readonly report: Report }
| { readonly request: "settings"; readonly settings: Settings }
/** False when the board already had each value. */
| { readonly request: "change-settings"; readonly isChanged: boolean }
/** `isOutputComplete` is false when a part of the output is damaged or lost. */
| {
    readonly request: "run";
    readonly exitStatus: number;
    readonly isOutputComplete: boolean;
};

export type ErrorCode =
| "authentication-failed"
| "board-older"
| "busy"
| "credentials-too-long"
| "failed"
| "invalid-argument"
| "module-older"
| "no-answer"
| "not-available"
| "not-found"
| "not-permitted"
| "permission-denied"
| "protocol"
| "too-large"
| "too-long"
| "transfer-damaged"
| "unsupported"
| OperationErrorCode;

/** Only from `manage`. */
export type OperationErrorCode =
/** The package has services. `report` names them: ask the person, then `allowServices`. */
| "consent-needed"
/** The registry files are too old or not complete. Get them again. */
| "expired"
/** The application is in place, but for example a service did not start: `recover`. */
| "incomplete"
/** The package is not for this board or its firmware. */
| "incompatible"
| "invalid-host-name"
/** The clock of the computer is before 2026. The person must correct it. */
| "invalid-time"
| "invalid-time-servers"
| "invalid-time-zone"
| "invalid-wifi-name"
| "invalid-wifi-password"
/** The installed application comes from a local archive. Remove it first. */
| "local-origin"
/** No registry file is the entry of this archive. */
| "no-entry"
/** The connection ended during a change: read `applications`, then `recover`. */
| "no-result"
/** The board cannot set its clock or make a directory. */
| "not-prepared"
| "not-restarted"
/** The board did not store a file. Its storage can be full. */
| "not-stored"
/** A signature or a digest is not correct, or the version is withdrawn. */
| "not-trusted"
/** Another session changed the application at the same time. */
| "other-archive"
/** The installed application comes from another repository. */
| "other-repository"
/** Another package operation runs. */
| "package-busy"
/** The registry files have more than one application for this archive. */
| "several-entries"
| "storage-full"
/** The board has a file with an incorrect name in its directory for installations. */
| "unexpected-file"
/** The module cannot read the record of the installed application. */
| "unknown-origin";

/**
 * `message` is for a log or for a detail. It can be text of the board, in the language of
 * its firmware, for each `code`. Show it with `textContent`.
 */
export interface ConsoleError extends Error {
    readonly code: ErrorCode;
    /**
     * What the board wrote during `manage`. For `consent-needed`, do not ask the person when
     * it is not complete.
     */
    readonly report?: Report;
}

/** The present part of `install`. */
export type Step =
| { readonly step: "prepare" }
/** Bytes of all files. */
| { readonly step: "send"; readonly sent: number; readonly total: number }
/** The board checks and installs the archive. This can take minutes. */
| { readonly step: "install" }
| { readonly step: "finish" };

/** Each text comes from the board: show it with `textContent`, never as markup. */
export type ConsoleEvent =
/**
 * The request ended well. One `completed`, `failed` or `closed` ends each request. Only
 * `completed` or `failed` ends `manage`: `closed` follows when the session is over too.
 */
| { readonly type: "completed"; readonly result: Result }
/** The request failed. Without a `closed` after it, the session stays open. */
| { readonly type: "failed"; readonly error: ConsoleError }
/** Complete bytes of the present file. It can start at 0 again. Not for `manage`. */
| { readonly type: "progress"; readonly bytes: number }
/** A new step of `install`. */
| ({ readonly type: "step" } & Step)
/** The status changed without a request, for example after a restart of the board. */
| { readonly type: "status"; readonly status: Status }
/** The next bytes of the output and the error output of a program. Not for `manage`. */
| { readonly type: "output"; readonly output: Uint8Array<ArrayBuffer> }
/** Other console text, for example the log of the board. */
| { readonly type: "text"; readonly text: Uint8Array<ArrayBuffer> }
/** The session is over. Without `error`, `end` or `interrupt` closed it. */
| { readonly type: "closed"; readonly error?: ConsoleError };

export interface Options {
    /** Longest frame. `short` is the default and correct for each board. */
    readonly frames?: "short" | "long" | undefined;
    /** Milliseconds without an answer before `no-answer`. 10,000 by default. */
    readonly answerTimeout?: number | undefined;
    /** Largest file or list that the session accepts, in bytes. 16 MiB by default. */
    readonly maximumSize?: number | undefined;
}



/**
 * A session with one request in progress at any given time.
 *
 * After each call, also of a request, send `takeOutput()` until it is `undefined`,
 * handle each `nextEvent()`, and set the timer for `nextDeadline()` again. Each time is
 * the value of `performance.now()`.
 *
 * A request throws a `ConsoleError` when it cannot start.
 */
export class ConsoleSession {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Repeat a request, end it, or keep the session open, when this is necessary.
     */
    advance(now: number): void;
    authenticate(userName: string, password: string): void;
    /**
     * Create the first account of the board and sign in with it. A password that no
     * board accepts throws `invalid-argument`.
     */
    createFirstAccount(userName: string, password: string): void;
    /**
     * Ask for the board and its firmware. Permitted before the sign-in.
     */
    describe(): void;
    /**
     * Allow management sessions on this board.
     */
    enable(): void;
    /**
     * End the session. The board shows its prompt again.
     */
    end(): void;
    /**
     * Stop the present request or program with Control+C, and end the session.
     */
    interrupt(): void;
    /**
     * The time of the last answer of the board. The status was correct at this time.
     */
    lastAnswer(): number | undefined;
    list(path: string): void;
    /**
     * Start an operation with more than one request. `completed` or `failed` ends it. When
     * the session is over too, `closed` follows.
     */
    manage(operation: Operation): void;
    constructor(options?: Options | null);
    /**
     * The time of the next necessary `advance`. It can be in the past.
     */
    nextDeadline(): number | undefined;
    nextEvent(): ConsoleEvent | undefined;
    /**
     * Start a session, or start again after `closed`.
     */
    open(): void;
    /**
     * Read a complete file and check its digest.
     */
    read(path: string): void;
    /**
     * Use bytes from the board.
     */
    receive(bytes: Uint8Array | number[], now: number): void;
    /**
     * Remove a file or an empty directory.
     */
    remove(path: string): void;
    /**
     * Run a program: a name in `/applications/executables`, or an absolute path.
     *
     * The session closes with `no-answer` after `silenceTimeout` milliseconds without
     * output. Without this value, the program has no limit, and only `interrupt` ends the
     * request after a restart of the board.
     */
    run(path: string, commandArguments: readonly string[], silenceTimeout?: number | null): void;
    statistics(path: string): void;
    /**
     * The next bytes to send. They can have a password: overwrite them after the use.
     */
    takeOutput(): Uint8Array<ArrayBuffer> | undefined;
    /**
     * Write a complete file. `mode` has the permission bits, at most `0o777`.
     *
     * The module copies `content`, and overwrites its copy at the end of the request.
     * Check the size of a file first: memory that is not sufficient stops the module.
     */
    write(path: string, content: Uint8Array | number[], mode?: number | null): void;
}

/**
 * The settings of the serial port.
 */
export function serialSettings(): SerialSettings;

/**
 * The rule of a time zone, from its name in the IANA database.
 */
export function timeZone(name: string): TimeZone | undefined;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_consolesession_free: (a: number, b: number) => void;
    readonly consolesession_advance: (a: number, b: number) => void;
    readonly consolesession_authenticate: (a: number, b: number, c: number, d: any) => [number, number];
    readonly consolesession_createFirstAccount: (a: number, b: number, c: number, d: any) => [number, number];
    readonly consolesession_describe: (a: number) => [number, number];
    readonly consolesession_enable: (a: number) => [number, number];
    readonly consolesession_end: (a: number) => [number, number];
    readonly consolesession_interrupt: (a: number) => void;
    readonly consolesession_lastAnswer: (a: number) => [number, number];
    readonly consolesession_list: (a: number, b: number, c: number) => [number, number];
    readonly consolesession_manage: (a: number, b: any) => [number, number];
    readonly consolesession_new: (a: number) => number;
    readonly consolesession_nextDeadline: (a: number) => [number, number];
    readonly consolesession_nextEvent: (a: number) => any;
    readonly consolesession_open: (a: number) => [number, number];
    readonly consolesession_read: (a: number, b: number, c: number) => [number, number];
    readonly consolesession_receive: (a: number, b: number, c: number, d: number) => void;
    readonly consolesession_remove: (a: number, b: number, c: number) => [number, number];
    readonly consolesession_run: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number];
    readonly consolesession_statistics: (a: number, b: number, c: number) => [number, number];
    readonly consolesession_takeOutput: (a: number) => any;
    readonly consolesession_write: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number];
    readonly serialSettings: () => any;
    readonly timeZone: (a: number, b: number) => any;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __externref_drop_slice: (a: number, b: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
